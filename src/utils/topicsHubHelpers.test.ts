import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTopicCardModels,
  filterTopicCards,
  groupTopicsByStrand,
  resolveTopicStrand,
  selectSmartFocusItem,
  summarizeGradeProgress,
  TopicCatalogItem,
} from './topicsHubHelpers';
import { TopicStudySession } from './studySession';

const emptySession = (code: string, overrides?: Partial<TopicStudySession>): TopicStudySession => ({
  topicCode: code,
  currentStep: 'knowledge',
  completedSteps: [],
  verifyResult: null,
  updatedAt: 0,
  ...overrides,
});

const SAMPLE_TOPICS: TopicCatalogItem[] = [
  {
    code: 'T12.KSHS',
    grade: 12,
    name: 'Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
    strand: 'DS',
    forms: [
      { code: 'F1', name: 'Tính đơn điệu của hàm số' },
      { code: 'F2', name: 'Cực trị của hàm số' },
    ],
  },
  {
    code: 'T12.OXYZ',
    grade: 12,
    name: 'Phương pháp tọa độ trong không gian Oxyz',
    strand: 'HH',
    forms: [{ code: 'F3', name: 'Phương trình mặt phẳng' }],
  },
  {
    code: 'T12.XSDK',
    grade: 12,
    name: 'Xác suất có điều kiện',
    strand: 'TK',
    forms: [
      { code: 'F4', name: 'Công thức Bayes' },
      { code: 'F5', name: 'Sơ đồ hình cây' },
    ],
  },
  {
    code: 'T12.TP',
    grade: 12,
    name: 'Nguyên hàm và Tích phân',
    forms: [{ code: 'F6', name: 'Ứng dụng tích phân tính diện tích' }],
  },
];

test('resolveTopicStrand respects explicit strand and falls back by topic code', () => {
  assert.equal(resolveTopicStrand('T12.OXYZ'), 'HH');
  assert.equal(resolveTopicStrand('T12.XSDK'), 'TK');
  assert.equal(resolveTopicStrand('T12.TP'), 'DS');
  assert.equal(resolveTopicStrand('CUSTOM', 'HH'), 'HH');
});

test('summarizeGradeProgress computes mastered count, total forms, and overall percentage', () => {
  const cards = buildTopicCardModels({
    topics: SAMPLE_TOPICS,
    masteryByCode: {
      'T12.KSHS': { value: 0.9, n: 10 }, // mastered (90%)
      'T12.OXYZ': { value: 0.4, n: 8 }, // weak (40%)
      'T12.XSDK': { value: 0.7, n: 6 }, // learning (70%)
    },
    nodeByCode: {
      'T12.KSHS': { code: 'T12.KSHS', questionCount: 40, mastery: 90, n: 10, status: 'mastered', lastAt: null },
      'T12.OXYZ': { code: 'T12.OXYZ', questionCount: 25, mastery: 40, n: 8, status: 'weak', lastAt: null },
    },
    readSession: (code) => emptySession(code),
  });

  const summary = summarizeGradeProgress(12, cards);
  assert.equal(summary.totalTopics, 4);
  assert.equal(summary.masteredTopics, 1);
  assert.equal(summary.weakTopics, 1);
  assert.equal(summary.learningTopics, 1);
  assert.equal(summary.unattemptedTopics, 1);
  assert.equal(summary.totalForms, 6);
  assert.equal(summary.overallPct, Math.round((90 + 40 + 70 + 0) / 4));
});

test('filterTopicCards supports unaccented Vietnamese search on topic and form names', () => {
  const cards = buildTopicCardModels({
    topics: SAMPLE_TOPICS,
    masteryByCode: {
      'T12.KSHS': { value: 0.88, n: 8 },
      'T12.OXYZ': { value: 0.35, n: 6 },
    },
    nodeByCode: {},
    readSession: (code) => emptySession(code),
  });

  const byForm = filterTopicCards(cards, { strand: 'all', status: 'all', query: 'cong thuc bayes' });
  assert.equal(byForm.length, 1);
  assert.equal(byForm[0].code, 'T12.XSDK');

  const byStrand = filterTopicCards(cards, { strand: 'HH', status: 'all', query: '' });
  assert.equal(byStrand.length, 1);
  assert.equal(byStrand[0].code, 'T12.OXYZ');

  const byWeak = filterTopicCards(cards, { strand: 'all', status: 'weak', query: '' });
  assert.equal(byWeak.length, 1);
  assert.equal(byWeak[0].code, 'T12.OXYZ');

  const noMatch = filterTopicCards(cards, { strand: 'all', status: 'all', query: 'khong ton tai xyz' });
  assert.equal(noMatch.length, 0);
});

test('groupTopicsByStrand orders strands canonically DS -> HH -> TK', () => {
  const cards = buildTopicCardModels({
    topics: [SAMPLE_TOPICS[2], SAMPLE_TOPICS[1], SAMPLE_TOPICS[0], SAMPLE_TOPICS[3]],
    masteryByCode: { 'T12.KSHS': { value: 0.92, n: 10 } },
    nodeByCode: {},
    readSession: (code) => emptySession(code),
  });

  const groups = groupTopicsByStrand(cards);
  assert.deepEqual(
    groups.map((g) => g.code),
    ['DS', 'HH', 'TK'],
  );
  assert.equal(groups[0].topics.length, 2);
  assert.equal(groups[0].masteredCount, 1);
});

test('selectSmartFocusItem prioritizes in-progress practice > continue topic > weakest topic > next topic', () => {
  const cards = buildTopicCardModels({
    topics: SAMPLE_TOPICS,
    masteryByCode: {
      'T12.OXYZ': { value: 0.35, n: 7 },
      'T12.KSHS': { value: 0.85, n: 9 },
    },
    nodeByCode: {},
    readSession: (code) =>
      code === 'T12.XSDK'
        ? emptySession(code, { currentStep: 'examples', completedSteps: ['knowledge'] })
        : emptySession(code),
  });

  const inProgress = selectSmartFocusItem({
    gradeTopics: cards,
    allTopics: cards,
    practiceInProgress: { id: 42, title: 'Luyện Nguyên hàm' },
    lastStudiedCode: 'T12.XSDK',
  });
  assert.equal(inProgress?.kind, 'practice-in-progress');
  assert.equal(inProgress?.attemptId, 42);

  const cont = selectSmartFocusItem({
    gradeTopics: cards,
    allTopics: cards,
    practiceInProgress: null,
    lastStudiedCode: 'T12.XSDK',
  });
  assert.equal(cont?.kind, 'continue-topic');
  assert.equal(cont?.topicCode, 'T12.XSDK');
  assert.equal(cont?.resumeStep, true);

  const weak = selectSmartFocusItem({
    gradeTopics: cards,
    allTopics: cards,
    practiceInProgress: null,
    lastStudiedCode: null,
  });
  assert.equal(weak?.kind, 'recommended-weak');
  assert.equal(weak?.topicCode, 'T12.OXYZ');

  const unattemptedCards = buildTopicCardModels({
    topics: SAMPLE_TOPICS,
    masteryByCode: {},
    nodeByCode: {},
    readSession: (code) => emptySession(code),
  });
  const next = selectSmartFocusItem({
    gradeTopics: unattemptedCards,
    allTopics: unattemptedCards,
    practiceInProgress: null,
    lastStudiedCode: null,
  });
  assert.equal(next?.kind, 'recommended-next');
  assert.equal(next?.topicCode, 'T12.KSHS');
});
