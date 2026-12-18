import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONSENT_TITLE,
  answersByTitle,
  isAllowedSocialUrl,
  issueBody,
  issueLabels,
  issueTitle,
  shanghaiDateKey,
  validateAnswers,
} from './sync-tally-clues.mjs';

const validAnswers = {
  机场名称: '测试云',
  机场网址: 'https://example.com',
  机场状态: '服务暂不可用',
  异常开始日期: '2026-12-18',
  使用的系统: 'iOS',
  使用的客户端: 'Shadowrocket',
  使用的运营商: '移动',
  是否重置订阅链接: '是',
  更新订阅是否成功: '否',
  机场是否发布相关通知: '不知道',
  能否联系机场方: '否',
  机场方是否有回应: '无',
  '1 周内不可用天数': '7',
  已使用时长: '1 年',
  近期续费套餐时长: '1 年',
  此前使用体验: '此前稳定',
  当前使用体验: '节点全部超时',
  昵称: '测试用户',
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

test('issue contains dedupe marker and ordered fields', () => {
  const submission = { id: 'abc123', submittedAt: '2026-12-18T14:30:00.000Z' };
  const body = issueBody(submission, validAnswers);
  assert.match(body, /<!-- tally-submission:abc123 -->/);
  assert.ok(body.indexOf('### 机场名称') < body.indexOf('### 社交媒体帖子链接'));
  assert.equal(issueTitle(validAnswers), '[机场跑路/风险反馈]：测试云');
});

test('issue labels classify airport status', () => {
  assert.deepEqual(issueLabels({ 机场状态: '已跑路' }), ['网站线索', '待审核', '已跑路']);
  assert.deepEqual(issueLabels({ 机场状态: '客服失联' }), ['网站线索', '待审核', '预警']);
  assert.deepEqual(issueLabels({ 机场状态: '节点大面积超时' }), ['网站线索', '待审核', '观察中 👀']);
});

test('Shanghai date key uses Asia Shanghai', () => {
  assert.equal(shanghaiDateKey(new Date('2026-12-18T16:30:00.000Z')), '2026-12-19');
});
