/**
 * 抓取页面可交互元素快照，为 AI 提供「编号 → 元素」映射
 */

const INTERACTIVE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'textarea',
  'select',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="searchbox"]',
  '[contenteditable="true"]',
  'summary',
  'label',
].join(', ');

/**
 * @param {import('playwright').Page} page
 */
export async function capturePageSnapshot(page) {
  return page.evaluate((selector) => {
    const REF_ATTR = 'data-luping-ref';

    document.querySelectorAll(`[${REF_ATTR}]`).forEach((el) => {
      el.removeAttribute(REF_ATTR);
    });

    function isVisible(el) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0;
    }

    function shortText(el) {
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      return text.slice(0, 100);
    }

    function labelFor(el) {
      if (el.id) {
        const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (label) return shortText(label);
      }
      const parent = el.closest('label');
      if (parent) return shortText(parent);
      return el.getAttribute('aria-label') || el.getAttribute('title') || '';
    }

    function nearestHeading(el) {
      let node = el.parentElement;
      while (node && node !== document.body) {
        const h = node.querySelector(':scope > h1, :scope > h2, :scope > h3');
        if (h && isVisible(h)) return shortText(h);
        const tag = node.tagName?.toLowerCase();
        if (tag === 'h1' || tag === 'h2' || tag === 'h3') return shortText(node);
        node = node.parentElement;
      }
      return '';
    }

    const headings = [...document.querySelectorAll('h1,h2,h3')]
      .filter(isVisible)
      .map((h) => ({ level: h.tagName.toLowerCase(), text: shortText(h) }))
      .slice(0, 10);

    const forms = [...document.querySelectorAll('form')]
      .filter(isVisible)
      .map((form, index) => {
        const fields = [...form.querySelectorAll('input,textarea,select')]
          .filter(isVisible)
          .map((f) => ({
            tag: f.tagName.toLowerCase(),
            type: f.type || f.getAttribute('role') || '',
            name: f.name || '',
            label: labelFor(f),
            placeholder: f.placeholder || '',
            required: !!f.required,
            value: f.value ?? '',
          }));
        const submitBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
        return {
          index,
          heading: nearestHeading(form),
          action: form.action || '',
          submitText: submitBtn ? shortText(submitBtn) : '',
          fields,
        };
      })
      .slice(0, 5);

    const landmarks = [];
    for (const sel of ['main', 'nav', '[role="main"]', '[role="navigation"]', '[role="search"]']) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) {
        landmarks.push({ role: sel.replace(/[\[\]="]/g, ''), preview: shortText(el).slice(0, 120) });
      }
    }

    const elements = [];
    const seen = new Set();

    for (const el of document.querySelectorAll(selector)) {
      if (!isVisible(el)) continue;
      if (seen.has(el)) continue;
      seen.add(el);

      const tag = el.tagName.toLowerCase();
      const type = el.getAttribute('type') || el.getAttribute('role') || '';

      if (tag === 'label' && !el.control && !shortText(el)) continue;

      const ref = elements.length;
      el.setAttribute(REF_ATTR, String(ref));

      const item = {
        ref,
        tag,
        type,
        text: shortText(el),
        label: labelFor(el),
        placeholder: el.placeholder || '',
        name: el.name || '',
        value: el.value ?? '',
        href: el.href || '',
        section: nearestHeading(el),
        required: !!el.required,
        disabled: !!el.disabled,
        checked: el.checked ?? undefined,
        options:
          tag === 'select'
            ? [...el.options].slice(0, 20).map((o) => o.text.trim()).filter(Boolean)
            : undefined,
      };

      elements.push(item);
      if (elements.length >= 100) break;
    }

    const bodyText = (document.body.innerText || '').replace(/\s+/g, ' ').trim();

    return {
      url: location.href,
      title: document.title,
      bodyPreview: bodyText.slice(0, 500),
      headings,
      forms,
      landmarks,
      elements,
    };
  }, INTERACTIVE_SELECTOR);
}

export function locatorByRef(page, ref) {
  return page.locator(`[data-luping-ref="${ref}"]`).first();
}

function formatFormSummary(forms) {
  if (!forms?.length) return [];
  return forms.map((f) => {
    const fieldDesc = f.fields
      .map((fld) => {
        const name = fld.label || fld.placeholder || fld.name || fld.type || '字段';
        const extra = [];
        if (fld.required) extra.push('必填');
        if (fld.value) extra.push(`已填:${fld.value}`);
        return `${name}(${fld.tag}${fld.type ? `/${fld.type}` : ''}${extra.length ? `,${extra.join(',')}` : ''})`;
      })
      .join(', ');
    const head = f.heading ? `「${f.heading}」` : `表单#${f.index}`;
    const submit = f.submitText ? ` 提交按钮:「${f.submitText}」` : '';
    return `- ${head}: ${fieldDesc || '（无字段）'}${submit}`;
  });
}

/**
 * 将快照格式化为 LLM 可读文本（结构化，便于理解页面语义）
 */
export function formatSnapshotForLLM(snapshot) {
  const sections = [
    `页面标题: ${snapshot.title}`,
    `当前 URL: ${snapshot.url}`,
  ];

  if (snapshot.headings?.length) {
    sections.push('', '页面标题层级:');
    for (const h of snapshot.headings) {
      sections.push(`- ${h.level}: ${h.text}`);
    }
  }

  if (snapshot.bodyPreview) {
    sections.push('', `正文摘要: ${snapshot.bodyPreview}`);
  }

  const formLines = formatFormSummary(snapshot.forms);
  if (formLines.length) {
    sections.push('', '表单结构（根据 label 理解字段含义）:');
    sections.push(...formLines);
  }

  if (snapshot.landmarks?.length) {
    sections.push('', '页面区域:');
    for (const lm of snapshot.landmarks) {
      sections.push(`- ${lm.role}: ${lm.preview}`);
    }
  }

  const lines = snapshot.elements.map((el) => {
    const parts = [`[${el.ref}] <${el.tag}`];
    if (el.type) parts[0] += ` type="${el.type}"`;
    parts[0] += '>';

    if (el.section) parts.push(`section="${el.section}"`);
    if (el.label) parts.push(`label="${el.label}"`);
    if (el.text && el.text !== el.label) parts.push(`text="${el.text}"`);
    if (el.placeholder) parts.push(`placeholder="${el.placeholder}"`);
    if (el.name) parts.push(`name="${el.name}"`);
    if (el.value) parts.push(`value="${el.value}"`);
    if (el.href) parts.push(`href="${el.href}"`);
    if (el.required) parts.push('required');
    if (el.disabled) parts.push('disabled');
    if (el.checked) parts.push('checked');
    if (el.options?.length) parts.push(`options=[${el.options.join(', ')}]`);

    return parts.join(' ');
  });

  sections.push('', '可交互元素（用 ref 编号操作）:');
  sections.push(...lines);

  return sections.join('\n');
}
