import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factsOf, emptyProfile, fieldsOf } from '../public/ui/catalog.js';
import { filterJobs, sortJobs, addUnique, fromApi, fromCrawl } from '../public/ui/jobfeed.js';

test('AI 에 주는 사실은 내가 고른 것뿐이고 학교 이름은 넣지 않는다', () => {
  assert.deepEqual(factsOf(emptyProfile()), []);
  const facts = factsOf({ ...emptyProfile(), grade: '2', major: '기계', certs: ['가기능사'], practice: ['용접'], strengths: ['끈기'] },
    { school: { name: '비밀고등학교', type: '마이스터' }, recordCerts: [{ title: '가기능사' }, { title: '나기능사' }], volunteerHours: 3 });
  assert.deepEqual(facts, ['마이스터고 기계 전공 2학년', '가기능사 취득', '나기능사 취득', '실습 경험: 용접', '봉사활동 3시간', '나의 강점: 끈기']);
  assert.ok(!facts.join().includes('비밀'));
});

test('빈 객체 프로필도 동작한다', () => {
  assert.deepEqual(factsOf({}), []);
});

test('제목과 업종으로 분야를 짐작한다', () => {
  assert.ok(fieldsOf('CNC 선반 가공 사원').includes('기계·가공'));
  assert.deepEqual(fieldsOf('가나다'), []);
});

const job = (over) => ({ id: 'a', source: 'saramin', title: '생산직', org: '가상', region: '대구 달서구', until: '2026-12-31', level: 'open', fields: ['생산·품질'], ...over });

test('고졸 조건·지역·분야·회사로 거르고 마감 지난 것은 뺀다', () => {
  const items = [job({}), job({ id: 'b', level: 'marked', region: '서울' }), job({ id: 'c', level: 'other' }), job({ id: 'd', until: '2026-01-01' })];
  const ids = (filter) => filterJobs(items, { now: '2026-12-01', ...filter }).map((j) => j.id).join('');
  assert.equal(ids({}), 'ab');
  assert.equal(ids({ level: 'marked' }), 'b');
  assert.equal(ids({ level: 'all' }), 'abc');
  assert.equal(ids({ region: '대구' }), 'a');
  assert.equal(ids({ field: 'IT' }), '');
  assert.equal(ids({ company: '(주)가상' }), 'ab');
});

test('고졸 대상 먼저 정렬한 뒤 마감 순', () => {
  const items = [job({ id: 'open', until: '2026-12-02' }), job({ id: 'late', level: 'marked', until: '2026-12-20' }), job({ id: 'soon', level: 'marked', until: '2026-12-05' })];
  assert.deepEqual(sortJobs(items, 'fit').map((j) => j.id), ['soon', 'late', 'open']);
  assert.deepEqual(sortJobs(items).map((j) => j.id), ['open', 'soon', 'late']);
});

test('같은 회사의 같은 공고는 하나로 합치고 고졸 표시는 살린다', () => {
  const map = new Map();
  addUnique(map, [job({ org: '(주)가상', title: '[대구] 생산직' })]);
  addUnique(map, [job({ id: 'z', org: '가상', title: '대구 생산직', level: 'marked' })]);
  assert.equal(map.size, 1);
  assert.deepEqual([[...map.values()][0].id, [...map.values()][0].level], ['a', 'marked']);
});

test('출처마다 고졸 적합도를 정한다', () => {
  assert.equal(fromApi({ kind: 'public', focused: false, highSchool: true, title: 't' }).level, 'open');
  assert.equal(fromApi({ kind: 'public', focused: false, highSchool: false, title: 't' }).level, 'other');
  assert.equal(fromApi({ kind: 'mma', edu: '고등학교졸업', title: 't' }).level, 'marked');
  assert.equal(fromCrawl({ key: 'alio:1', source: 'alio', title: '일반 채용', focused: false }).level, 'other');
  assert.equal(fromCrawl({ key: 's:1', source: 'saramin', title: '채용', focused: false }).level, 'open');
});
