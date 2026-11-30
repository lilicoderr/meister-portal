// 눌러서 고르는 선택지들과, 내 정보를 AI 에 줄 "사실" 목록으로 바꾸는 함수. 화면과 무관(테스트 대상).
export const REGIONS = ['서울', '경기', '인천', '대전', '세종', '충북', '충남', '대구', '경북', '부산', '울산', '경남', '광주', '전남', '전북', '강원', '제주'];

export const MAJORS = ['기계', '자동화·로봇', '전기', '전자', '금형', '용접·산업설비', '화학·에너지', '건설·건축', 'IT·소프트웨어', '디자인', '경영·사무'];

export const CERTS = [
  '컴퓨터응용선반기능사', '컴퓨터응용밀링기능사', '전산응용기계제도기능사', '기계가공조립기능사', '설비보전기능사', '생산자동화기능사',
  '전기기능사', '전자기기기능사', '승강기기능사', '피복아크용접기능사', '특수용접기능사', '금형기능사',
  '위험물기능사', '가스기능사', '에너지관리기능사', '공조냉동기계기능사', '전산응용건축제도기능사', '정보처리기능사',
  '정보기기운용기능사', '지게차운전기능사', '컴퓨터활용능력 2급', '워드프로세서', '한국사능력검정시험',
];

export const PRACTICE = ['선반 가공', '밀링 가공', 'CNC 프로그래밍', '2D CAD', '3D 모델링', '측정·검사', '용접', '조립·정비', 'PLC', '전기 배선', '회로 제작', '코딩', '문서 작성'];

export const ACTIVITIES = ['전공 동아리', '기능반', '기능경기대회 참가', '학급·학생회 임원', '교내 프로젝트', '현장실습', '아르바이트', '봉사 동아리', '교내 대회 수상', '무단결석 없음(개근)'];

export const STRENGTHS = ['꼼꼼함', '책임감', '성실함', '끈기', '빠른 적응', '협업', '안전 의식', '문제 해결', '배우려는 태도', '정리 정돈', '소통'];

export const ROLES = ['생산·기계가공', '설비보전·정비', '전기·전자', '품질 관리', '설계·CAD', '운전·운영', '연구 보조', 'IT·전산', '사무·행정'];

export const QUESTIONS = [
  '지원 동기와 입사 후 포부', '지원 동기', '직무를 위해 준비한 경험과 역량', '성장 과정', '성격의 장점과 보완할 점', '협업하며 문제를 해결한 경험', '가장 끈기 있게 해낸 일',
];

export const LIMITS = ['400', '600', '800', '1000'];

export const COMPANIES = [
  '한국수력원자력', '한국동서발전', '한국전력공사', '한국남동발전', '한국가스공사', '한국철도공사', '삼성전자', '삼성전기', '삼성SDI',
  'SK하이닉스', '현대자동차', '현대모비스', 'LG전자', 'LG에너지솔루션', '포스코', '두산에너빌리티', '한화에어로스페이스', 'HD현대중공업', '국방과학연구소',
];

export const PROFILE_GROUPS = [
  ['certs', '딴 자격증', CERTS, '자격증 이름 입력'],
  ['practice', '실습에서 해 본 것', PRACTICE, '해 본 실습'],
  ['activities', '활동', ACTIVITIES, '활동 이름'],
  ['strengths', '내 강점', STRENGTHS, '강점'],
  ['stories', '기억에 남는 일 (한 줄씩, 선택)', [], '예: 선반 실습에서 공차를 맞추려고 3일 다시 깎음'],
];

export const emptyProfile = () => ({ grade: '', major: '', certs: [], practice: [], activities: [], strengths: [], stories: [] });

/** 내 정보 → 사실 문장. 사용자가 고른 것만 들어간다. */
export function factsOf(profile = emptyProfile(), { school, recordCerts = [], volunteerHours = 0 } = {}) {
  const facts = [];
  const who = [profile.major ? `${profile.major} 전공` : '', profile.grade ? `${profile.grade}학년` : ''].filter(Boolean).join(' ');
  const kind = school?.type === '마이스터' ? '마이스터고' : school?.type === '특성화' ? '특성화고' : who || school ? '고등학교' : '';
  if (kind) facts.push(`${kind} ${who}`.trim());
  const certs = [...new Set([...(profile.certs || []), ...recordCerts.map((c) => c.title)])];
  for (const cert of certs) facts.push(`${cert} 취득`);
  if (profile.practice?.length) facts.push(`실습 경험: ${profile.practice.join(', ')}`);
  for (const activity of profile.activities || []) facts.push(`활동: ${activity}`);
  if (volunteerHours > 0) facts.push(`봉사활동 ${volunteerHours}시간`);
  if (profile.strengths?.length) facts.push(`나의 강점: ${profile.strengths.join(', ')}`);
  for (const story of profile.stories || []) facts.push(`겪은 일: ${story}`);
  return facts;
}

/** 지원 자격·분야를 제목과 업종 글자로 짐작한다(거르기용). */
export const FIELDS = [
  ['기계·가공', /기계|가공|금형|CNC|선반|밀링|설계|CAD|조립|용접|배관|정비|설비|보전/i],
  ['전기·전자', /전기|전자|반도체|통신|계전|회로|발전|전력|배터리|이차전지/],
  ['생산·품질', /생산|제조|품질|검사|QC|QA|공정|포장|오퍼레이터/i],
  ['화학·바이오', /화학|바이오|제약|환경|에너지|가스|위험물|연구/],
  ['건설·안전', /건설|건축|토목|안전|소방|시설|전문시공/],
  ['IT', /IT|소프트웨어|개발자|전산|정보|네트워크|보안|웹/i],
  ['사무·서비스', /사무|행정|경영|회계|총무|영업|마케팅|서비스|상담|간호|의료|조리|판매/],
];
export const fieldsOf = (text) => FIELDS.filter(([, pattern]) => pattern.test(String(text || ''))).map(([name]) => name);
