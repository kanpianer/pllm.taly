import { pathToFileURL } from 'node:url';

export const FIELD_ORDER = [
  '机场名称',
  '机场网址',
  '机场状态',
  '异常开始日期',
  '使用的系统',
  '使用的客户端',
  '使用的运营商',
  '是否重置订阅链接',
  '更新订阅是否成功',
  '机场是否发布相关通知',
  '能否联系机场方',
  '1 周内不可用天数',
  '已使用时长',
  '近期续费套餐时长',
  '此前使用体验',
  '当前使用体验',
  '其他细节补充',
  '社交媒体帖子链接',
];

const FIELD_EMOJI = {
  '机场名称': '🏷️', '机场网址': '🔗', '机场状态': '🔄', '异常开始日期': '🕐',
  '使用的系统': '🖥️', '使用的客户端': '💻', '使用的运营商': '📡', '是否重置订阅链接': '🔁',
  '更新订阅是否成功': '✅', '机场是否发布相关通知': '📢', '能否联系机场方': '📞',
  '1 周内不可用天数': '📅', '已使用时长': '⏳', '近期续费套餐时长': '💰',
  '此前使用体验': '📖', '当前使用体验': '📊', '其他细节补充': '📌', '社交媒体帖子链接': '📱',
};

const REQUIRED_FIELDS = FIELD_ORDER.filter((field) => field !== '其他细节补充');

const SOCIAL_DOMAINS = [
  'threads.com',
  'threads.net',
  'x.com',
  'twitter.com',
  'weibo.com',
  'xiaohongshu.com',
  'xhslink.com',
  'bilibili.com',
  'b23.tv',
  't.me',
  'facebook.com',
  'instagram.com',
  'zhihu.com',
  'v2ex.com',
  'reddit.com',
  'youtube.com',
  'youtu.be',
  'douyin.com',
  'kuaishou.com',
];

const LABELS = [
  { name: '网站线索', color: '0e8a16', description: '由网站表单提交的跑路线索' },
  { name: '待审核', color: 'fbca04', description: '等待人工审核' },
  { name: '观察中 👀', color: '1d76db', description: '观察中的机场风险反馈' },
  { name: '预警', color: 'd93f0b', description: '机场服务异常或失联预警' },
  { name: '已跑路', color: 'b60205', description: '人工确认机场已经跑路' },
];

export function issueLabels(answers) {
  const status = String(answers['机场状态'] || '');
  const classification = ['已跑路', '服务暂不可用', '客服失联', '无法登录或订阅'].some((item) => status.includes(item))
    ? '预警'
    : '观察中 👀';
  return ['网站线索', '待审核', classification];
}

export function normalizeAnswer(response, optionTextById = new Map()) {
  const value = response?.formattedAnswer ?? response?.answer;
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value
      .map((item) => optionTextById.get(String(item)) || String(item))
      .join('、')
      .trim();
  }
  if (typeof value === 'object') return JSON.stringify(value);
  const text = String(value).trim();
  return optionTextById.get(text) || text;
}

export function answersByTitle(questions, submission, optionTextById = new Map()) {
  const titleByQuestionId = new Map(
    (questions || []).map((question) => [question.id, question.title]),
  );
  const answers = {};
  for (const response of submission?.responses || []) {
    const title = titleByQuestionId.get(response.questionId);
    if (title) answers[title] = normalizeAnswer(response, optionTextById);
  }
  return answers;
}

export function isAllowedSocialUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return SOCIAL_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export function validateAnswers(answers) {
  const errors = [];
  for (const field of REQUIRED_FIELDS) {
    if (!String(answers[field] || '').trim()) errors.push(`缺少${field}`);
  }
  if (answers['社交媒体帖子链接'] && !isAllowedSocialUrl(answers['社交媒体帖子链接'])) {
    errors.push('社交媒体帖子链接域名不在允许清单');
  }
  if (answers['是否重置订阅链接'] === '是' && !['是', '否'].includes(answers['更新订阅是否成功'])) {
    errors.push('更新订阅后未填写是否成功');
  }
  for (const field of ['机场网址']) {
    if (answers[field] && !isHttpUrl(answers[field])) errors.push(`${field}不是有效网址`);
  }
  return errors;
}

function cleanText(value, maxLength = 4000) {
  return String(value || '')
    .replace(/@/g, '＠')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

function formatDateAnswer(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : text;
}

export function shanghaiDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function shanghaiDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || '未知');
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function issueTitle(answers) {
  const airport = cleanText(answers['机场名称'], 80).replace(/\s+/g, ' ');
  return `[机场跑路/风险反馈]：${airport}`;
}

export function issueBody(submission, answers) {
  const lines = [
    `<!-- tally-submission:${submission.id} -->`,
    '### 线索来源',
    '',
    '- 来源：Tally 跑路线索表单',
    `- Tally submission ID：${submission.id}`,
    `- 提交时间：${shanghaiDateTime(submission.submittedAt)}（上海时间）`,
    '',
  ];

  const blockStart = FIELD_ORDER.indexOf('此前使用体验');
  FIELD_ORDER.forEach((field, index) => {
    let value = answers[field] || '';
    if (field === '异常开始日期') value = formatDateAnswer(value);
    const text = cleanText(value) || '未填写';
    if (index < blockStart) {
      // 同行格式，行尾两空格让 GitHub 按行换行显示
      lines.push(`${FIELD_EMOJI[field] || ''} ${field}：${text}  `);
    } else {
      if (index === blockStart) lines.push('');
      lines.push(`${FIELD_EMOJI[field] || ''} ${field}：  `, text, '');
    }
  });

  lines.push(
    '### 审核提示',
    '',
    '本 Issue 由 Tally 表单自动同步，尚未人工审核。社交媒体帖子链接只校验域名，未自动核实帖子的作者和内容。',
  );
  return lines.join('\n');
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text.slice(0, 1000) };
  }
  if (!response.ok) {
    const message = body.message || response.statusText;
    throw new Error(`${options.method || 'GET'} ${url} 返回 ${response.status}：${message}`);
  }
  return body;
}

function tallyHeaders(apiKey) {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'tally-version': '2025-02-01',
  };
}

function githubHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function fetchOptionTextById(formId, apiKey) {
  const form = await requestJson(`https://api.tally.so/forms/${encodeURIComponent(formId)}`, {
    headers: tallyHeaders(apiKey),
  });
  const optionTextById = new Map();
  for (const block of form.blocks || []) {
    if (block.type === 'DROPDOWN_OPTION' && block.payload?.text) {
      optionTextById.set(block.uuid, block.payload.text);
    }
  }
  return optionTextById;
}

async function fetchTallySubmissions(formId, apiKey, startDate) {
  let page = 1;
  let questions = [];
  const submissions = [];

  while (true) {
    const query = new URLSearchParams({
      page: String(page),
      limit: '50',
      filter: 'completed',
      startDate,
    });
    const body = await requestJson(
      `https://api.tally.so/forms/${encodeURIComponent(formId)}/submissions?${query}`,
      { headers: tallyHeaders(apiKey) },
    );
    if (page === 1) questions = body.questions || [];
    submissions.push(...(body.submissions || []));
    if (!body.hasMore) break;
    page += 1;
  }

  submissions.sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
  return { questions, submissions };
}

async function fetchExistingIssues(repository, token, since) {
  const issues = [];
  let page = 1;
  while (true) {
    const query = new URLSearchParams({
      state: 'all',
      labels: '网站线索',
      per_page: '100',
      page: String(page),
      since,
    });
    const body = await requestJson(
      `https://api.github.com/repos/${repository}/issues?${query}`,
      { headers: githubHeaders(token) },
    );
    issues.push(...body.filter((issue) => !issue.pull_request));
    if (body.length < 100) break;
    page += 1;
  }
  return issues;
}

async function ensureLabels(repository, token) {
  const existing = await requestJson(
    `https://api.github.com/repos/${repository}/labels?per_page=100`,
    { headers: githubHeaders(token) },
  );
  const names = new Set(existing.map((label) => label.name));
  for (const label of LABELS) {
    if (names.has(label.name)) continue;
    await requestJson(`https://api.github.com/repos/${repository}/labels`, {
      method: 'POST',
      headers: { ...githubHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(label),
    });
  }
}

export async function syncTallyClues(env = process.env) {
  const tallyApiKey = env.TALLY_API_KEY;
  const githubToken = env.GITHUB_TOKEN;
  const repository = env.GITHUB_REPOSITORY || 'kanpianer/pllm.taly';
  const formId = env.TALLY_FORM_ID || 'VplxD6';
  const dailyLimit = Number(env.DAILY_LIMIT || 200);

  if (!tallyApiKey) throw new Error('缺少 TALLY_API_KEY');
  if (!githubToken) throw new Error('缺少 GITHUB_TOKEN');
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1) throw new Error('DAILY_LIMIT 必须是正整数');

  // 只取最近 24 小时的新反馈，不再把全部历史反馈过一遍。
  // 已建 Issue 正文里的 submission ID 仍做去重，窗口内重复触发也不会重复建。
  const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ questions, submissions }, optionTextById, existingIssues] = await Promise.all([
    fetchTallySubmissions(formId, tallyApiKey, windowStart),
    fetchOptionTextById(formId, tallyApiKey),
    fetchExistingIssues(repository, githubToken, windowStart),
  ]);

  const processedIds = new Set();
  for (const issue of existingIssues) {
    const match = String(issue.body || '').match(/<!-- tally-submission:([A-Za-z0-9_-]+) -->/);
    if (match) processedIds.add(match[1]);
  }

  const today = shanghaiDateKey();
  let createdToday = existingIssues.filter(
    (issue) => shanghaiDateKey(new Date(issue.created_at)) === today,
  ).length;

  const pending = submissions.filter((submission) => !processedIds.has(submission.id));
  console.log(
    `Tally 最近24小时已完成提交 ${submissions.length} 条，未同步 ${pending.length} 条，今天已建网站线索 Issue ${createdToday} 个，每日上限 ${dailyLimit} 个。`,
  );

  if (!pending.length) return { created: 0, skipped: 0, pending: 0 };
  await ensureLabels(repository, githubToken);

  let created = 0;
  let skipped = 0;
  for (const submission of pending) {
    if (createdToday >= dailyLimit) {
      console.log(`已达到今天 ${dailyLimit} 个上限，剩余提交留到明天处理。`);
      break;
    }

    const answers = answersByTitle(questions, submission, optionTextById);
    const errors = validateAnswers(answers);
    if (errors.length) {
      skipped += 1;
      console.log(`跳过 Tally 提交 ${submission.id}：${errors.join('；')}`);
      continue;
    }

    const issue = await requestJson(`https://api.github.com/repos/${repository}/issues`, {
      method: 'POST',
      headers: { ...githubHeaders(githubToken), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: issueTitle(answers),
        body: issueBody(submission, answers),
        labels: issueLabels(answers),
      }),
    });
    created += 1;
    createdToday += 1;
    console.log(`已创建 Issue #${issue.number}：${issue.html_url}`);
  }

  return { created, skipped, pending: pending.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  syncTallyClues().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
