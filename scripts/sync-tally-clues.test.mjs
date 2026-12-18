import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONSENT_TITLE,
  answersByTitle,
  isAllowedSocialUrl,
  issueBody,
  issueTitle,
  normalizeAnswer,
  shanghaiDateKey,
  validateAnswers,
} from './sync-tally-clues.mjs';

const validAnswers = {
  机场名称: '测试云',
  机场状态: '服务暂不可用',
  是否更新订阅链接: '是',
  更新订阅是否成功: '否',
  机场是否发布相关通知: '不知道',
  当前使用体验: '节点全部超时',
  其他细节补充: '今天开始无法使用',
  社交媒体帖子链接: 'https://www.threads.com/@example/post/abc',
  [CONSENT_TITLE]: '同意',
};

test('valid answers pass validation', () => {
  assert.deepEqual(validateAnswers(validAnswers), []);
});

test('social url domain is restricted', () => {
  assert.equal(isAllowedSocialUrl('https://x.com/example/status/1'), true);
  assert.equal(isAllowedSocialUrl('https://example.com/post/1'), false);
  assert.equal(isAllowedSocialUrl('https://threads.com.evil.example/post/1'), false);
});

test('subscription update requires success answer', () => {
  const answers = { ...validAnswers, 更新订阅是否成功: '' };
  assert.match(validateAnswers(answers).join('；'), /更新订阅后未填写是否成功/);
});

test('answers map by question title and formatted answer wins', () => {
  const questions = [{ id: 'q1', title: '机场状态' }];
  const submission = {
    responses: [{ questionId: 'q1', answer: 'option-id', formattedAnswer: '已跑路' }],
  };
  assert.deepEqual(answersByTitle(questions, submission), { 机场状态: '已跑路' });
});

test('evidence images are summarized without publishing file links', () => {
  const answer = normalizeAnswer({
    answer: [
      { id: 'file-1', name: 'private.png', url: 'https://example.com/private.png?token=secret', mimeType: 'image/png', size: 123 },
      { id: 'file-2', name: 'second.jpg', url: 'https://example.com/second.jpg?token=secret', mimeType: 'image/jpeg', size: 456 },
    ],
    formattedAnswer: 'private.png, second.jpg',
  });
  assert.equal(answer, '已上传 2 张证据图片，文件保存在 Tally，审核时查看。');
  assert.doesNotMatch(answer, /example\.com|private\.png|secret/);
});

test('issue contains dedupe marker and ordered fields', () => {
  const submission = { id: 'abc123', submittedAt: '2026-12-18T14:30:00.000Z' };
  const body = issueBody(submission, validAnswers);
  assert.match(body, /<!-- tally-submission:abc123 -->/);
  assert.ok(body.indexOf('### 机场名称') < body.indexOf('### 社交媒体帖子链接'));
  assert.equal(issueTitle(validAnswers), '[机场跑路/风险反馈]：测试云');
});

test('Shanghai date key uses Asia Shanghai', () => {
  assert.equal(shanghaiDateKey(new Date('2026-12-18T16:30:00.000Z')), '2026-12-19');
});
