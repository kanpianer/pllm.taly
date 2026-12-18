#!/usr/bin/env node
/**
 * scripts/sync.mjs
 * 同步 GitHub 上游与本站仓库 Issues 及用户评论到 src/data/issues.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanIssueBody } from '../src/utils/issueCleaner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPOSITORIES = [
  { repo: 'limbopro/Paolujichang', source: 'upstream' },
  { repo: 'kanpianer/pllm.taly', source: 'site' },
];
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const OUTPUT_FILE = path.join(__dirname, '../src/data/issues.json');
const OVERRIDES_FILE = path.join(__dirname, '../src/data/classification-overrides.json');
const CLASSIFICATION_OVERRIDES = fs.existsSync(OVERRIDES_FILE)
  ? JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf8'))
  : { upstream: {} };
const RISK_LABELS = {
  runaway: { name: '已跑路', color: 'b60205' },
  high: { name: '预警', color: 'd93f0b' },
  warning: { name: '观察中 👀', color: '5750e0' },
  resolved: { name: '已恢复', color: '0e8a16' },
  archive: { name: '归档', color: '6a737d' },
};

function classificationOverride(issue, source) {
  if (source !== 'upstream') return null;
  const override = CLASSIFICATION_OVERRIDES.upstream?.[String(issue.number)];
  if (!override || !RISK_LABELS[override.riskLevel]) return null;
  const issueUpdated = Date.parse(issue.updated_at || issue.updatedAt || '');
  const reviewedUpdated = Date.parse(override.reviewedUpdatedAt || '');
  if (!Number.isNaN(issueUpdated) && !Number.isNaN(reviewedUpdated) && issueUpdated > reviewedUpdated) return null;
  return override;
}

async function fetchJSON(url) {
  const headers = {
    'User-Agent': 'paolu-dashboard-sync/1.0',
    'Accept': 'application/vnd.github+json',
  };
  if (GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${GITHUB_TOKEN}`;
  }

  const res = await fetch(url, { headers });
  if (res.status === 403 || res.status === 429) {
    const reset = res.headers.get('x-ratelimit-reset');
    const resetTime = reset ? new Date(parseInt(reset, 10) * 1000).toLocaleTimeString() : '稍后';
    console.warn(`⚠️ GitHub API 达到访问限额 (HTTP ${res.status})，限额将于 ${resetTime} 重置。`);
    throw new Error(`Rate limit exceeded (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(`GitHub API HTTP ${res.status}: ${res.statusText}`);
  }
  return res.json();
}

function sectionValue(body, title) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(body || '').match(new RegExp(`^###\\s*${escaped}\\s*\\n+([\\s\\S]*?)(?=\\n###\\s|$)`, 'm'));
  return match ? match[1].trim().replace(/\s+/g, ' ') : '';
}

function airportStatus(body = '') {
  const section = sectionValue(body, '机场状态');
  if (section) return section;
  const match = String(body).match(/机场状态[\*：:]+\s*([^\n]+)/);
  return match ? match[1].trim() : '';
}

function cleanSummary(cleanedBody = '') {
  if (!cleanedBody) return '原贴未提供文字描述';

  // 提取用户填写的有效信息
  const fields = [];
  const sectionName = sectionValue(cleanedBody, '机场名称');
  if (sectionName) fields.push(`【机场】${sectionName}`);
  const nameMatch = sectionName ? null : cleanedBody.match(/[\*🏷️\s]*机场名称[\*：:]+\s*([^\n]+)/);
  if (nameMatch && nameMatch[1].trim() && !nameMatch[1].includes('**')) {
    fields.push(`【机场】${nameMatch[1].trim()}`);
  }
  const sectionExperience = sectionValue(cleanedBody, '当前使用体验');
  if (sectionExperience) fields.push(`【现状】${sectionExperience}`);
  const expMatch = sectionExperience ? null : cleanedBody.match(/[\*📊\s]*机场当前使用体验[\*：:]+\s*([^\n]+)/);
  if (expMatch && expMatch[1].trim() && !expMatch[1].includes('**')) {
    fields.push(`【现状】${expMatch[1].trim()}`);
  }
  const sectionDays = sectionValue(cleanedBody, '1 周内不可用天数');
  if (sectionDays) fields.push(`【不可用】${sectionDays}天`);
  const daysMatch = sectionDays ? null : cleanedBody.match(/[\*📅\s]*1周内的不可用天数[\*：:]+\s*([^\n]+)/);
  if (daysMatch && daysMatch[1].trim() && !daysMatch[1].includes('**')) {
    fields.push(`【不可用】${daysMatch[1].trim()}天`);
  }
  const sectionNote = sectionValue(cleanedBody, '其他细节补充');
  if (sectionNote && sectionNote !== '未填写') fields.push(`【补充】${sectionNote}`);
  const noteMatch = sectionNote ? null : cleanedBody.match(/[\*📌\s]*其他细节补充[\*：:]+\s*([^\n]+)/);
  if (noteMatch && noteMatch[1].trim() && !noteMatch[1].includes('**')) {
    fields.push(`【补充】${noteMatch[1].trim()}`);
  }

  // 净化其余文字作为摘要
  const cleanText = cleanedBody
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*.*?\*\*/g, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  let summary = fields.join(' · ');
  if (!summary && cleanText.length > 5) {
    summary = cleanText.slice(0, 180);
  } else if (cleanText.length > 10 && summary.length < 80) {
    summary = `${summary} - ${cleanText.slice(0, 120)}`;
  }

  return (summary || cleanText || '原贴未提供文字摘要，请前往 GitHub 查看原贴。').slice(0, 220);
}

function detectRiskLevel(issue, source = 'upstream') {
  const override = classificationOverride(issue, source);
  if (override) return override.riskLevel;
  const state = (issue.state || '').toUpperCase();
  const labels = (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name || ''));
  const title = issue.title || '';
  const updatedRaw = issue.updated_at || issue.updatedAt || '';
  const updatedMs = updatedRaw ? new Date(updatedRaw).getTime() : NaN;
  const isStale90d =
    state === 'OPEN' && !Number.isNaN(updatedMs) && Date.now() - updatedMs > 90 * 86400000;

  if (source === 'site') {
    if (labels.some((l) => l.includes('已解决') || l.includes('误报') || l.includes('已恢复'))) return 'resolved';
    // 本站线索的已跑路只能由维护者手动加标签确认，用户自选状态不能自动定性。
    if (labels.some((l) => l === '已跑路')) return 'runaway';
    const status = airportStatus(issue.body || '');
    const statusOptions = ['已跑路', '服务暂不可用', '节点大面积超时', '客服失联', '无法登录或订阅', '其他异常'].filter((item) => status.includes(item));
    if (state === 'CLOSED') return 'archive';
    if (!status.includes('...') && statusOptions.length < 6 && statusOptions.some((item) => ['已跑路', '服务暂不可用', '客服失联', '无法登录或订阅'].includes(item))) return 'high';
    return 'warning';
  }

  // 1. 明确标记已解决 / 误报 / 已恢复（无论是否已关闭或标题含跑路字样，均归类到已恢复）
  if (labels.some((l) => l.includes('已解决') || l.includes('问题已解决') || l.includes('误报') || l.includes('已恢复'))) {
    return 'resolved';
  }

  // 2. 明确标记为已跑路标签（无论 OPEN 或 CLOSED，均归类到已跑路，不因超时降级）
  if (labels.some((l) => l.includes('已跑路') || l.includes('runaway'))) {
    return 'runaway';
  }

  // 3. 明确标记过久无人回应 -> 归档
  if (labels.some((l) => l.includes('过久无人回应'))) {
    return 'archive';
  }

  // 4. 已关闭（归档）Issue 处理
  if (state === 'CLOSED') {
    if (labels.some((l) => l.includes('正常'))) {
      return 'resolved';
    }
    if (
      title.includes('误报') ||
      title.includes('恢复') ||
      title.includes('解除') ||
      /(?<!不|未|没)解决/.test(title)
    ) {
      return 'resolved';
    }
    return 'archive';
  }

  // 5. 无「已跑路」标签且超过 90 天无动态的 OPEN Issue -> 降级归档
  if (isStale90d) {
    return 'archive';
  }

  // 6. 观察中 / 需更多反馈 / 持续异常 标签 -> 归入观察中（不归入预警分类）
  if (labels.some((l) => l.includes('观察中') || l.includes('需更多反馈') || l.includes('更多反馈') || l.includes('持续异常'))) {
    return 'warning';
  }

  // 7. 情节恶劣标签，或标题/标签疑似跑路 / 失联预警 -> 预警
  if (
    labels.some((l) => l.includes('情节恶劣') || l.includes('跑路')) ||
    title.includes('已跑路') ||
    title.includes('跑路') ||
    title.includes('删库') ||
    title.includes('失联')
  ) {
    return 'high';
  }

  // 8. 预警 / 风险标签或标题 -> 预警
  if (labels.some((l) => l.includes('预警') || l.includes('风险')) || title.includes('预警')) {
    return 'high';
  }

  // 9. 观察 / 断流 / 全红 / 超时 / 风控 -> 观察中
  if (
    title.includes('观察') ||
    title.includes('断流') ||
    title.includes('全红') ||
    title.includes('超时') ||
    title.includes('风控')
  ) {
    return 'warning';
  }

  return 'warning';
}

function normalizeLabels(issue, source, riskLevel, hasOverride = false) {
  const labels = (issue.labels || []).map((l) => {
    let name = typeof l === 'string' ? l : l.name || '';
    if (name.includes('过久无人回应')) name = '过久无人回应 💤';
    else if (name.includes('问题已解决')) name = '已解决 👌';
    else if (name.includes('需要更多反馈')) name = '需更多反馈 🤔';
    return { name, color: typeof l === 'string' ? '666666' : l.color || '666666' };
  }).filter((label) => label.name);
  if (source === 'site') {
    const additions = [{ name: '网站线索', color: '0e8a16' }];
    if ((issue.state || '').toUpperCase() === 'OPEN') additions.push({ name: '待审核', color: 'fbca04' });
    additions.push(RISK_LABELS[riskLevel] || RISK_LABELS.warning);
    for (const label of additions) {
      if (!labels.some((item) => item.name === label.name)) labels.push(label);
    }
  } else if (hasOverride) {
    const categoryNames = new Set(Object.values(RISK_LABELS).map((label) => label.name));
    const kept = labels.filter((label) => !categoryNames.has(label.name));
    kept.push(RISK_LABELS[riskLevel] || RISK_LABELS.warning);
    return kept;
  }
  return labels;
}

function cleanSiteBody(body = '') {
  return cleanIssueBody(body)
    .replace(/^###\s*线索来源\s*\n+[\s\S]*?(?=\n###\s*机场名称)/m, '')
    .replace(/\n###\s*审核提示\s*\n+[\s\S]*$/m, '')
    .trim();
}

/**
 * 抓取仓库范围内的最新用户评论并按 Issue 归集
 */
async function fetchRepoComments(repo, maxPages = 200) {
  console.log(`💬 正在抓取 ${repo} 社区用户评论...`);
  const commentsByIssue = new Map();
  let complete = true;

  for (let page = 1; page <= maxPages; page++) {
    try {
      const url = `https://api.github.com/repos/${repo}/issues/comments?per_page=100&sort=updated&direction=desc&page=${page}`;
      const batch = await fetchJSON(url);
      if (!Array.isArray(batch) || batch.length === 0) break;

      for (const c of batch) {
        if (!c.issue_url || !c.body) continue;
        const issueId = parseInt(c.issue_url.split('/').pop(), 10);
        if (Number.isNaN(issueId)) continue;

        if (!commentsByIssue.has(issueId)) {
          commentsByIssue.set(issueId, []);
        }

        commentsByIssue.get(issueId).push({
          author: c.user?.login || '匿名用户',
          text: c.body.replace(/\r\n/g, '\n').slice(0, 20000).trim(),
          createdAt: c.created_at || '',
        });
      }
      if (batch.length < 100) break;
      if (page === maxPages) complete = false;
      await new Promise((r) => setTimeout(r, 150));
    } catch (err) {
      console.warn(`评论抓取第 ${page} 页跳过: ${err.message}`);
      complete = false;
      break;
    }
  }

  console.log(`💬 已匹配到 ${commentsByIssue.size} 个 Issue 的用户评论（完整拉取: ${complete ? '是' : '否'}）。`);
  return { commentsByIssue, complete };
}

async function fetchRepoIssues(repository) {
  const rawIssues = [];
  let complete = true;
  for (let page = 1; page <= 50; page++) {
    const url = `https://api.github.com/repos/${repository.repo}/issues?state=all&per_page=100&page=${page}`;
    console.log(`📥 正在拉取 ${repository.repo} 第 ${page} 页 Issue...`);
    let list;
    try {
      list = await fetchJSON(url);
    } catch (err) {
      console.warn(`${repository.repo} 第 ${page} 页抓取中断: ${err.message}`);
      complete = false;
      break;
    }
    if (!Array.isArray(list) || list.length === 0) break;
    rawIssues.push(...list.filter((issue) => !issue.pull_request).map((issue) => ({ ...issue, __source: repository.source, __repo: repository.repo })));
    if (list.length < 100) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return { issues: rawIssues, complete };
}

async function sync() {
  const forceFresh = process.argv.includes('--fresh');
  console.log('🚀 开始同步上游与本站仓库 Issues...');
  console.log(GITHUB_TOKEN ? '🔑 已检测到 GITHUB_TOKEN，使用鉴权模式' : '⚠️ 未提供 GITHUB_TOKEN，使用匿名模式（受 60 次/小时限制）');

  const existingIssues = !forceFresh && fs.existsSync(OUTPUT_FILE)
    ? JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8'))
    : [];
  const existingIssuesMap = new Map(existingIssues.map((item) => [`${item.source || 'upstream'}:${item.id}`, item]));

  const fetched = [];
  for (const repository of REPOSITORIES) {
    const result = await fetchRepoIssues(repository);
    fetched.push({ repository, ...result });
    console.log(`📊 ${repository.repo} 获取到 ${result.issues.length} 条 Issue，完整拉取: ${result.complete ? '是' : '否'}`);
  }

  const rawIssues = fetched.flatMap((item) => item.issues);
  if (rawIssues.length === 0 && fs.existsSync(OUTPUT_FILE)) {
    console.log('ℹ️ 未获取到新数据，保留原有的 issues.json 文件。');
    return;
  }

  const commentsBySource = new Map();
  for (const { repository } of fetched) {
    commentsBySource.set(repository.source, await fetchRepoComments(repository.repo, GITHUB_TOKEN ? 200 : 10));
  }

  const formattedIssues = rawIssues.map((issue) => {
    const source = issue.__source;
    const riskLevel = detectRiskLevel(issue, source);
    const cleanedBody = source === 'site' ? cleanSiteBody(issue.body || '') : cleanIssueBody(issue.body || '');
    const summary = cleanSummary(cleanedBody);
    const labels = normalizeLabels(issue, source, riskLevel, Boolean(classificationOverride(issue, source)));
    const commentResult = commentsBySource.get(source);
    const freshComments = commentResult.commentsByIssue.get(issue.number) || [];
    const displayId = source === 'site' ? `site-${issue.number}` : issue.number;
    const mergedComments = [...freshComments];
    if (!commentResult.complete && !forceFresh) {
      const prevComments = existingIssuesMap.get(`${source}:${displayId}`)?.latestComments || [];
      for (const pc of prevComments) {
        if (!mergedComments.some((fc) => fc.createdAt === pc.createdAt || fc.text === pc.text)) mergedComments.push(pc);
      }
    }
    mergedComments.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      id: displayId,
      issueNumber: issue.number,
      source,
      repository: issue.__repo,
      title: issue.title || `Issue #${issue.number}`,
      state: (issue.state || 'open').toUpperCase(),
      url: issue.html_url || `https://github.com/${issue.__repo}/issues/${issue.number}`,
      createdAt: issue.created_at || new Date().toISOString(),
      updatedAt: issue.updated_at || new Date().toISOString(),
      riskLevel,
      labels,
      summary,
      body: cleanedBody,
      commentCount: issue.comments || 0,
      reactionCount: issue.reactions?.total_count || 0,
      latestComments: mergedComments.slice(0, 100),
    };
  });

  for (const item of fetched) {
    if (item.complete) continue;
    const fetchedIds = new Set(formattedIssues.filter((issue) => issue.source === item.repository.source).map((issue) => String(issue.id)));
    for (const existing of existingIssues) {
      const source = existing.source || 'upstream';
      if (source === item.repository.source && !fetchedIds.has(String(existing.id))) formattedIssues.push(existing);
    }
  }

  formattedIssues.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(formattedIssues, null, 2), 'utf8');
  console.log(`✅ 成功写入 ${formattedIssues.length} 条数据至 ${OUTPUT_FILE}`);
}

sync().catch((err) => {
  console.error('❌ 同步发生错误:', err);
  if (!fs.existsSync(OUTPUT_FILE)) {
    fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
    fs.writeFileSync(OUTPUT_FILE, '[]', 'utf8');
  }
});
