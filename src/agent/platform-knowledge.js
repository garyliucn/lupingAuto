/**
 * 平台/产品知识库：把用户口语中的产品名映射到网站与能力
 */

export const PLATFORMS = [
  {
    id: 'jimeng',
    names: ['即梦AI', '即梦ai', '即梦', 'jimeng', 'dreamina', '剪映梦'],
    siteName: '即梦AI',
    url: 'https://jimeng.jianying.com/',
    category: 'ai-creative',
    description: '字节跳动旗下 AI 图片/视频生成平台，支持文生图、文生视频',
    capabilities: ['文生图', '文生视频', 'AI绘画', '智能画布'],
  },
  {
    id: 'kling',
    names: ['可灵AI', '可灵', 'kling', 'klingai'],
    siteName: '可灵AI',
    url: 'https://klingai.com/',
    category: 'ai-creative',
    description: '快手旗下 AI 视频与图片生成平台',
    capabilities: ['文生视频', '文生图'],
  },
  {
    id: 'tongyi-wanxiang',
    names: ['通义万相', '万相', 'wanxiang'],
    siteName: '通义万相',
    url: 'https://tongyi.aliyun.com/wanxiang/',
    category: 'ai-creative',
    description: '阿里云 AI 绘画与视频生成',
    capabilities: ['文生图', '文生视频'],
  },
  {
    id: 'doubao',
    names: ['豆包', 'doubao'],
    siteName: '豆包',
    url: 'https://www.doubao.com/',
    category: 'ai-chat',
    description: '字节跳动 AI 对话助手，也支持图片生成',
    capabilities: ['对话', '文生图'],
  },
  {
    id: 'liblib',
    names: ['liblib', '哩布哩布', 'LiblibAI'],
    siteName: 'LiblibAI',
    url: 'https://www.liblib.art/',
    category: 'ai-creative',
    description: 'AI 绘画模型社区与生成平台',
    capabilities: ['文生图'],
  },
  {
    id: 'midjourney',
    names: ['midjourney', 'MJ'],
    siteName: 'Midjourney',
    url: 'https://www.midjourney.com/',
    category: 'ai-creative',
    description: '国际 AI 绘画平台',
    capabilities: ['文生图'],
  },
  {
    id: 'iciba',
    names: ['词霸', '金山词霸', 'iciba'],
    siteName: '金山词霸',
    url: 'https://www.iciba.com',
    category: 'dictionary',
    description: '在线词典与翻译',
    capabilities: ['查词', '翻译'],
  },
  {
    id: 'baidu',
    names: ['百度', 'baidu'],
    siteName: '百度',
    url: 'https://www.baidu.com',
    category: 'search',
    description: '中文搜索引擎',
    capabilities: ['搜索'],
  },
  {
    id: 'sina',
    names: ['新浪网', '新浪首页', '新浪', 'sina'],
    siteName: '新浪',
    url: 'https://www.sina.com.cn/',
    category: 'portal',
    description: '新浪门户网站首页',
    capabilities: ['浏览新闻', '滚动浏览'],
  },
  {
    id: 'github',
    names: ['github'],
    siteName: 'GitHub',
    url: 'https://github.com',
    category: 'dev',
    description: '代码托管平台',
    capabilities: ['搜索代码', '浏览仓库'],
  },
];

/** 按名称长度优先匹配，避免短词误伤 */
export function matchPlatform(goal = '') {
  const lower = goal.toLowerCase();
  let best = null;
  let bestLen = 0;

  for (const platform of PLATFORMS) {
    for (const name of platform.names) {
      const hit = goal.includes(name) || lower.includes(name.toLowerCase());
      if (hit && name.length > bestLen) {
        best = platform;
        bestLen = name.length;
      }
    }
  }

  return best;
}

/** 解析用户自然语言意图为结构化信息 */
export function parseUserIntent(goal = '') {
  const intent = {
    raw: goal,
    platform: null,
    action: null,
    imagePrompt: null,
    videoPrompt: null,
    searchQuery: null,
    openOnly: false,
    scroll: null,
  };

  const platform = matchPlatform(goal);
  if (platform) {
    intent.platform = {
      id: platform.id,
      name: platform.siteName,
      url: platform.url,
      category: platform.category,
      description: platform.description,
    };
  }

  if (/滚动|scroll|滑到|划到|浏览到底|翻到底/i.test(goal)) {
    const scroll = {
      target: /顶部|最上|回到顶|top/i.test(goal) ? 'top' : 'bottom',
      speed: /慢慢|缓慢|匀速|逐渐|slow|smooth/i.test(goal) ? 'slow'
        : /快速|飞快|快速|fast/i.test(goal) ? 'fast' : 'normal',
    };
    intent.scroll = scroll;
    intent.action = 'scroll';
    intent.openOnly = false;
  } else if (/生成|绘制|画|创作|做一|文生图|文生视频/i.test(goal)) {
    if (/视频|短片|动画|clip/i.test(goal)) intent.action = 'generate_video';
    else intent.action = 'generate_image';
  } else if (/搜索|查询|查找|查一下|翻译/i.test(goal)) {
    intent.action = 'search';
  } else if (/注册|登录|signup|sign\s*in/i.test(goal)) {
    intent.action = intent.action || (/登录|sign\s*in/i.test(goal) ? 'login' : 'register');
  } else if (/打开|访问|进入|去|逛/i.test(goal)) {
    intent.action = 'open';
    intent.openOnly = !/生成|搜索|注册|填写|提交/.test(goal);
  }

  const quoted = [...goal.matchAll(/[「『"']([^」』"']+)[」』"']/g)].map((m) => m[1].trim());
  if (quoted.length) {
    if (intent.action === 'generate_video') intent.videoPrompt = quoted[0];
    else if (intent.action === 'generate_image') intent.imagePrompt = quoted[0];
    else intent.searchQuery = quoted[0];
  }

  const imagePatterns = [
    /(?:生成|画|制作|创作|做)(?:一个|一张|一幅|个)?(.+?)(?:的)?(?:图片|图像|插画|海报|壁纸|照片)/,
    /(?:生成|画|制作|创作|做)(?:一个|一张|一幅|个)?(.+?)$/,
  ];
  if (!intent.imagePrompt && (intent.action === 'generate_image' || /图|画|海报|壁纸/.test(goal))) {
    for (const re of imagePatterns) {
      const m = goal.match(re);
      if (m?.[1]) {
        let prompt = m[1].trim();
        prompt = prompt.replace(/^(?:打开|访问|进入|去|在)?/, '');
        prompt = prompt.replace(/^(?:即梦|即梦AI|可灵|豆包|通义万相|词霸|百度)+(?:上|里)?/, '');
        prompt = prompt.replace(/^(?:生成|画|制作|创作|做)/, '').trim();
        if (prompt.length >= 2) {
          intent.imagePrompt = prompt;
          if (!intent.action) intent.action = 'generate_image';
          break;
        }
      }
    }
  }

  const searchPatterns = [
    /(?:搜索|查询|查找|查一下|翻译)\s*[「『"']?([^「『"',，。；\n]+)/,
    /(?:search|query)\s+["']?([^"',]+)/i,
  ];
  if (!intent.searchQuery) {
    for (const re of searchPatterns) {
      const m = goal.match(re);
      if (m?.[1]) {
        intent.searchQuery = m[1].trim();
        if (!intent.action) intent.action = 'search';
        break;
      }
    }
  }

  return intent;
}

export function formatPlatformListForLLM() {
  return PLATFORMS.map((p) =>
    `- ${p.siteName}（${p.names.slice(0, 3).join('/')}）→ ${p.url} ：${p.description}`
  ).join('\n');
}

export function formatIntentForLog(intent) {
  const parts = [];
  if (intent.platform) parts.push(`平台: ${intent.platform.name}（${intent.platform.description}）`);
  if (intent.action) {
    const actionLabels = {
      generate_image: '生成图片',
      generate_video: '生成视频',
      search: '搜索',
      register: '注册',
      login: '登录',
      open: '打开网站',
      scroll: '滚动页面',
    };
    parts.push(`动作: ${actionLabels[intent.action] ?? intent.action}`);
  }
  if (intent.scroll) {
    const targetLabel = intent.scroll.target === 'top' ? '顶部' : '底部';
    const speedLabels = { slow: '缓慢匀速', normal: '正常', fast: '快速' };
    parts.push(`滚动: ${speedLabels[intent.scroll.speed] ?? '匀速'}滚到页面${targetLabel}`);
  }
  if (intent.imagePrompt) parts.push(`绘图提示词: ${intent.imagePrompt}`);
  if (intent.videoPrompt) parts.push(`视频提示词: ${intent.videoPrompt}`);
  if (intent.searchQuery) parts.push(`搜索内容: ${intent.searchQuery}`);
  return parts.join(' | ');
}

export function intentToGoalHints(intent) {
  const hints = {};
  if (intent.platform) {
    hints.platform = intent.platform.name;
    hints.platformUrl = intent.platform.url;
    hints.platformType = intent.platform.category;
  }
  if (intent.action) hints.action = intent.action;
  if (intent.imagePrompt) hints.imagePrompt = intent.imagePrompt;
  if (intent.videoPrompt) hints.videoPrompt = intent.videoPrompt;
  if (intent.searchQuery) hints.searchQuery = intent.searchQuery;
  if (intent.scroll) {
    hints.scrollTarget = intent.scroll.target;
    hints.scrollSpeed = intent.scroll.speed;
    hints.scrollMode = 'smooth_continuous';
    hints.scrollHint = '使用 scroll_smooth 一次性匀速滚到目标，不要分多次小步滚动或点击元素';
  }
  return hints;
}

export function resolveUrlFromIntent(goal, intent = parseUserIntent(goal)) {
  if (intent.platform?.url) {
    return {
      url: intent.platform.url,
      siteName: intent.platform.name,
      source: 'platform',
      reasoning: `识别到「${intent.platform.name}」— ${intent.platform.description}`,
      intent,
    };
  }
  return null;
}
