import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xmlItems } from '../lib/data.js';
import job, { acceptsHighSchool, maskPII, normPublic, normMma, normPublicDetail, filterJobs, sortByDeadline } from '../lib/ext/jobs.js';

// 모든 값은 가짜다(실제 공고·이름·번호가 아님).
const pubRow = {
  recrutPblntSn: 900001, instNm: '테스트공단', ncsCdNmLst: '기계,전기', workRgnNmLst: '대구,부산', recrutSeNm: '신입',
  acbgCondNmLst: '고졸,대졸(4년)', recrutNope: 5, pbancEndYmd: '20990101', srcUrl: 'https://example.test/job/1', recrutPbancTtl: '샘플 채용 공고',
};

const mmaXml = `<?xml version="1.0" encoding="UTF-8"?>
<response><header><resultCode>00</resultCode><resultMsg>NORMAL SERVICE.</resultMsg></header>
<body><items>
<item><cygonggoNo>1001</cygonggoNo><cyjemokNm>샘플 산업기능요원 모집</cyjemokNm><eopcheNm>가나다(주)</eopcheNm>
<eopjongGbcdNm>기계</eopjongGbcdNm><geunmujy>대구광역시 샘플구</geunmujy><cjhakryeok>고등학교졸업</cjhakryeok>
<magamDt>20990301</magamDt><mjinwonNm>2명</mjinwonNm><damdangjaFnm>테스트담당</damdangjaFnm>
<ddjyeonrakcheoNo>010-0000-0000</ddjyeonrakcheoNo><dpyeonrakcheoNo>053-000-0000</dpyeonrakcheoNo>
<ddeopmuNm>생산부</ddeopmuNm><hmpgAddr>http://example.test</hmpgAddr><yuhyoYn>Y</yuhyoYn>
<bokrihs>국민연금, 연차</bokrihs><jeopsubb>이력서 제출, 문의 010-1111-2222</jeopsubb><gyjogeonCdNm>2600~2800만원</gyjogeonCdNm></item>
<item><cygonggoNo>1002</cygonggoNo><cyjemokNm>대졸만 뽑는 공고</cyjemokNm><eopcheNm>라마(주)</eopcheNm>
<eopjongGbcdNm>전자</eopjongGbcdNm><geunmujy>서울특별시 샘플구</geunmujy><cjhakryeok>대학 졸업(2,3년)</cjhakryeok>
<magamDt>20990301</magamDt><yuhyoYn>Y</yuhyoYn></item>
</items><totalCount>2</totalCount></body></response>`;

test('고졸 가능 판정: 고졸·고등학교·학력무관은 가능, 대졸만은 불가', () => {
  assert.equal(acceptsHighSchool('고졸,대졸(4년)'), true);
  assert.equal(acceptsHighSchool('고등학교졸업'), true);
  assert.equal(acceptsHighSchool('학력무관'), true);
  assert.equal(acceptsHighSchool('대학 졸업(2,3년)'), false);
  assert.equal(acceptsHighSchool(''), false);
});

test('개인 정보 가림: 전화·이메일·주민번호 형태를 가린다', () => {
  const masked = maskPII('문의 010-0000-0000 또는 test@example.test, 900101-1234567');
  assert.equal(masked.includes('0000-0000'), false);
  assert.equal(masked.includes('@'), false);
  assert.equal(masked.includes('1234567'), false);
});

test('공공기관 목록: 날짜를 YYYY-MM-DD 로, 고졸 표시와 원문 주소(http)만 남긴다', () => {
  const j = normPublic(pubRow);
  assert.equal(j.id, 'pub-900001');
  assert.equal(j.sn, '900001');
  assert.equal(j.until, '2099-01-01');
  assert.equal(j.highSchool, true);
  assert.equal(j.url, 'https://example.test/job/1');
  assert.equal(normPublic({ ...pubRow, srcUrl: 'javascript:alert(1)' }).url, null);
});

test('병무청 목록: 담당자 이름·담당자 연락처는 버리고 대표 연락처만 남긴다', () => {
  const [a, b] = xmlItems(mmaXml).map(normMma);
  const text = JSON.stringify(a);
  assert.equal(a.phone, '053-000-0000');
  assert.equal(text.includes('테스트담당'), false);
  assert.equal(text.includes('010-0000-0000'), false);
  assert.equal(a.apply.includes('010-1111-2222'), false);
  assert.equal(a.highSchool, true);
  assert.equal(a.industry, '기계');
  assert.equal(a.region, '대구광역시 샘플구');
  assert.equal(a.until, '2099-03-01');
  assert.equal(b.highSchool, false);
});

test('공공기관 상세: 첨부는 이름과 http 링크만, 본문의 개인 정보는 가린다', () => {
  const d = normPublicDetail({
    aplyQlfcCn: '담당 010-0000-0000 자격', prefCn: '우대 A', prefCondCn: '조건 B', disqlfcRsn: '결격',
    scrnprcdrMthdExpln: '서류 후 면접', nonatchRsn: '온라인 접수', pbancBgngYmd: '20990101', pbancEndYmd: '20990201',
    steps: [{ recrutPbancTtl: '서류', recrutNope: 3, aplyNope: 10, cmpttRt: 3.3 }],
    files: [{ atchFileNm: '공고문.pdf', url: 'https://files.example.test/a.pdf' }, { atchFileNm: '나쁜 링크', url: 'ftp://x' }],
  });
  assert.equal(d.qualification.includes('0000-0000'), false);
  assert.equal(d.preference, '우대 A\n조건 B');
  assert.deepEqual(d.period, ['2099-01-01', '2099-02-01']);
  assert.deepEqual(d.files, [{ name: '공고문.pdf', url: 'https://files.example.test/a.pdf' }, { name: '나쁜 링크', url: null }]);
  assert.equal(d.steps[0].headcount, 3);
});

test('거르기: 지역·업종·검색어·고졸만, 마감 지난 것은 뺀다', () => {
  const items = [
    { id: 'a', title: '기계 설계', org: '갑', region: '대구,부산', industry: '기계', type: '신입', edu: '고졸', highSchool: true, until: '2099-02-01' },
    { id: 'b', title: '회계 보조', org: '을', region: '서울', industry: '경영', type: '신입', edu: '대졸', highSchool: false, until: '2099-01-01' },
    { id: 'c', title: '지난 공고', org: '병', region: '대구', industry: '기계', type: '신입', edu: '고졸', highSchool: true, until: '2000-01-01' },
  ];
  const now = '2026-12-01';
  assert.deepEqual(filterJobs(items, { now }).map((j) => j.id), ['a', 'b']);
  assert.deepEqual(filterJobs(items, { now, region: '대구' }).map((j) => j.id), ['a']);
  assert.deepEqual(filterJobs(items, { now, industry: '기계', highSchoolOnly: true }).map((j) => j.id), ['a']);
  assert.deepEqual(filterJobs(items, { now, keyword: '회계' }).map((j) => j.id), ['b']);
});

test('정렬: 마감 빠른 순, 마감 없는 것은 뒤로', () => {
  const sorted = sortByDeadline([{ id: 'x', until: null }, { id: 'y', until: '2099-05-01' }, { id: 'z', until: '2099-01-01' }]);
  assert.deepEqual(sorted.map((j) => j.id), ['z', 'y', 'x']);
});

test('확장 기능 형식: id·label·routes 가 있고 호스트는 쓰지 않는다', () => {
  assert.equal(job.id, 'jobs');
  assert.equal(job.label, '취업');
  assert.deepEqual(job.hosts, []);
  assert.equal(typeof job.routes.list, 'function');
  assert.equal(typeof job.routes.detail, 'function');
});
