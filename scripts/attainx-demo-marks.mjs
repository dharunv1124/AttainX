import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const API_BASE = "https://attainx-api.onrender.com/api";
const EXPECTED_ROSTER_SIZE = 64;
const EXPECTED_TYPES = ["INTERNAL_1", "INTERNAL_2", "MODEL"];
const APPLY_MODE = process.argv[2] === "--apply";
const DRY_RUN_MODE =
  process.argv.length === 2 ||
  (process.argv.length === 3 && process.argv[2] === "--dry-run");

if (process.argv.length > 3 || (!APPLY_MODE && !DRY_RUN_MODE)) {
  throw new Error("Usage: node scripts/attainx-demo-marks.mjs [--dry-run|--apply]");
}

function normalize(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

function exactlyOne(rows, description) {
  if (rows.length !== 1) {
    throw new Error(`Expected exactly one ${description}; found ${rows.length}. Stopping without writes.`);
  }
  return rows[0];
}

async function request(path, { method = "GET", body } = {}) {
  if (method !== "GET" && !APPLY_MODE) {
    throw new Error("Write request blocked in dry-run mode.");
  }

  const headers = { Accept: "application/json" };
  const token = process.env.ATTAINX_API_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    throw new Error(`${method} ${path} failed: ${error.message}`);
  }

  const responseText = await response.text();
  let data;
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(`${method} ${path} returned non-JSON HTTP ${response.status}.`);
    }
  }
  if (!response.ok) {
    const detail = data?.detail ?? data?.message ?? responseText ?? response.statusText;
    throw new Error(`${method} ${path} failed with HTTP ${response.status}: ${JSON.stringify(detail)}`);
  }
  if (data === undefined) {
    throw new Error(`${method} ${path} returned an empty response.`);
  }
  return data;
}

function assertArray(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} response was not a JSON array.`);
  return value;
}

function assertTargetContext(exam, target) {
  const checks = [
    [exam.batch_id === target.batch.id, "batch"],
    [exam.department_id === target.department.id, "department"],
    [normalize(exam.department_code) === "CSE", "department code"],
    [exam.year_id === target.year.id, "year"],
    [normalize(exam.year_name) === "3RD YEAR", "year name"],
    [exam.section_id === target.section.id, "section"],
    [normalize(exam.section_name) === "A", "section name"],
    [exam.subject_id === target.subject.id, "subject"],
    [normalize(exam.subject_name) === "COMPUTER NETWORKS", "subject name"],
    [exam.semester_id === target.subject.semester_id, "semester"],
  ];
  const mismatch = checks.find(([valid]) => !valid);
  if (mismatch) {
    throw new Error(`Exam ${exam.id} has a mismatched ${mismatch[1]}; stopping without writes.`);
  }
}

async function listSubjects(departmentId, yearId, semesterId, batchId) {
  const pageSize = 100;
  const subjects = [];
  for (let skip = 0; skip <= 10_000; skip += pageSize) {
    const query = new URLSearchParams({
      department_id: String(departmentId),
      year_id: String(yearId),
      semester_id: String(semesterId),
      batch_id: String(batchId),
      include_inactive: "true",
      skip: String(skip),
      limit: String(pageSize),
    });
    const page = assertArray(
      await request(`/subjects?${query}`),
      "Subjects",
    );
    subjects.push(...page);
    if (page.length < pageSize) return subjects;
  }
  throw new Error("Subject pagination exceeded the safety limit.");
}

async function discoverTarget() {
  const [batches, departments, years] = await Promise.all([
    request("/academic/batches"),
    request("/departments"),
    request("/academic/years"),
  ]);
  const batch = exactlyOne(
    assertArray(batches, "Batches").filter(
      (row) => row.start_year === 2024 && row.end_year === 2028,
    ),
    "2024–2028 batch",
  );
  const department = exactlyOne(
    assertArray(departments, "Departments").filter(
      (row) => normalize(row.code) === "CSE",
    ),
    "CSE department",
  );
  const year = exactlyOne(
    assertArray(years, "Years").filter(
      (row) => row.year_number === 3 && normalize(row.name) === "3RD YEAR",
    ),
    "3rd Year",
  );

  const sections = assertArray(
    await request(
      `/academic/sections?${new URLSearchParams({
        batch_id: String(batch.id),
        department_id: String(department.id),
        year_id: String(year.id),
      })}`,
    ),
    "Sections",
  ).filter(
    (row) =>
      normalize(row.name) === "A" &&
      row.batch_id === batch.id &&
      row.department_id === department.id &&
      row.year_id === year.id,
  );
  const section = exactlyOne(sections, "Section A in the target batch, department, and year");

  const semesters = assertArray(
    await request(`/academic/semesters?year_id=${year.id}`),
    "Semesters",
  ).filter((row) => row.year_id === year.id);
  const subjectMatchesBySemester = await Promise.all(
    semesters.map(async (semester) =>
      (await listSubjects(department.id, year.id, semester.id, batch.id))
        .filter((subject) => normalize(subject.name) === "COMPUTER NETWORKS")
        .map((subject) => ({ ...subject, semester_id: semester.id })),
    ),
  );
  const subject = exactlyOne(
    subjectMatchesBySemester.flat().filter(
      (row) =>
        row.batch_id === batch.id &&
        row.department_id === department.id &&
        row.year_id === year.id &&
        row.is_active === true,
    ),
    "active Computer Networks subject in the target batch, department, and year",
  );

  const exams = assertArray(
    await request(
      `/exams?${new URLSearchParams({
        batch_id: String(batch.id),
        department_id: String(department.id),
        year_id: String(year.id),
        section_id: String(section.id),
        subject_id: String(subject.id),
      })}`,
    ),
    "Exams",
  );
  const targetExams = exams.filter(
    (exam) =>
      exam.batch_id === batch.id &&
      exam.department_id === department.id &&
      exam.year_id === year.id &&
      exam.section_id === section.id &&
      exam.subject_id === subject.id,
  );
  if (targetExams.length !== EXPECTED_TYPES.length) {
    throw new Error(
      `Expected exactly the three target exams; found ${targetExams.length}. Stopping without writes.`,
    );
  }
  for (const examType of EXPECTED_TYPES) {
    exactlyOne(
      targetExams.filter((exam) => normalize(exam.exam_type) === examType),
      `${examType} exam for the exact target`,
    );
  }
  if (new Set(targetExams.map((exam) => normalize(exam.exam_type))).size !== EXPECTED_TYPES.length) {
    throw new Error("Target exams have duplicate or unexpected exam types. Stopping without writes.");
  }

  return { batch, department, year, section, subject, targetExams };
}

function verifyExamDetail(detail, target, examType) {
  assertTargetContext(detail, target);
  if (normalize(detail.exam_type) !== examType) {
    throw new Error(`Exam ${detail.id} returned an unexpected exam type.`);
  }
  if (!Number.isFinite(Number(detail.pass_percentage)) ||
      Number(detail.pass_percentage) <= 0 ||
      Number(detail.pass_percentage) > 100) {
    throw new Error(`Exam ${detail.id} has an invalid CO pass percentage.`);
  }
}

function verifyQuestionPattern(exam, questions) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error(`Exam ${exam.id} has no configured questions.`);
  }
  const questionNumbers = new Set();
  const questionIds = new Set();
  for (const question of questions) {
    if (!Number.isInteger(question.id) || !question.question_number ||
        !Number.isInteger(Number(question.max_marks)) ||
        Number(question.max_marks) <= 0 || !question.co_code) {
      throw new Error(`Exam ${exam.id} contains an incomplete or unsupported question configuration.`);
    }
    if (questionNumbers.has(String(question.question_number)) || questionIds.has(question.id)) {
      throw new Error(`Exam ${exam.id} contains duplicate question IDs or numbers.`);
    }
    questionNumbers.add(String(question.question_number));
    questionIds.add(question.id);
  }

  const counts = new Map();
  for (const question of questions) {
    const max = Number(question.max_marks);
    counts.set(max, (counts.get(max) ?? 0) + 1);
  }
  const total = questions.reduce((sum, question) => sum + Number(question.max_marks), 0);
  const type = normalize(exam.exam_type);
  const valid =
    type === "MODEL"
      ? questions.length === 15 && counts.get(2) === 10 && counts.get(8) === 5 && total === 60
      : questions.length === 13 && counts.get(2) === 10 && counts.get(10) === 3 && total === 50;
  if (!valid) {
    throw new Error(
      `Exam ${exam.id} (${type}) does not match the requested question pattern; found ${questions.length} questions totaling ${total}.`,
    );
  }

  const questionCos = new Set(questions.map((question) => normalize(question.co_code)));
  const coveredCos = new Set((exam.covered_cos ?? []).map(normalize));
  if (questionCos.size === 0 || [...questionCos].some((co) => !coveredCos.has(co))) {
    throw new Error(`Exam ${exam.id} has a question mapping outside its covered COs.`);
  }
  for (const co of coveredCos) {
    if (!questionCos.has(co)) {
      throw new Error(`Exam ${exam.id} has a covered CO with no configured question.`);
    }
  }
}

function stableHash(value) {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pairKey(registerNo, questionNumber) {
  return JSON.stringify([normalize(registerNo), String(questionNumber).trim()]);
}

function buildMarkPlan(exam, roster, questions, savedMarks) {
  const questionsByCo = new Map();
  for (const question of questions) {
    const co = normalize(question.co_code);
    questionsByCo.set(co, [...(questionsByCo.get(co) ?? []), question]);
  }

  const savedByPair = new Map();
  for (const mark of savedMarks) {
    const studentKey = normalize(mark.register_no);
    const question = questions.find(
      (item) => String(item.question_number) === String(mark.question_number),
    );
    if (!studentKey || !question) {
      throw new Error(`Exam ${exam.id} has a saved mark outside its configured roster/questions.`);
    }
    const rosterStudent = roster.find((student) => normalize(student.register_no) === studentKey);
    if (!rosterStudent) {
      throw new Error(`Exam ${exam.id} has a saved mark for a student outside its roster.`);
    }
    if (mark.question_id !== question.id) {
      throw new Error(`Exam ${exam.id} has a saved mark with an inconsistent question ID.`);
    }
    const value = Number(mark.obtained_mark);
    if (!Number.isFinite(value) || value < 0 || value > Number(question.max_marks)) {
      throw new Error(`Exam ${exam.id} has an invalid existing mark; no values will be changed.`);
    }
    const key = pairKey(mark.register_no, mark.question_number);
    if (savedByPair.has(key)) {
      throw new Error(`Exam ${exam.id} contains duplicate saved student/question marks.`);
    }
    savedByPair.set(key, { ...mark, obtained_mark: value, question });
  }

  const rankedStudents = [...roster].sort((left, right) => {
    const leftHash = stableHash(`${exam.id}|${normalize(left.register_no)}|demo-v1`);
    const rightHash = stableHash(`${exam.id}|${normalize(right.register_no)}|demo-v1`);
    return leftHash - rightHash || normalize(left.register_no).localeCompare(normalize(right.register_no));
  });
  const passPercentage = Number(exam.pass_percentage);
  const weakCandidates = [];
  for (const student of rankedStudents) {
    const weakCo = [...questionsByCo.keys()].find((co) => {
      const coQuestions = questionsByCo.get(co);
      const max = coQuestions.reduce((sum, question) => sum + Number(question.max_marks), 0);
      const existing = coQuestions.reduce(
        (sum, question) =>
          sum + (savedByPair.get(pairKey(student.register_no, question.question_number))?.obtained_mark ?? 0),
        0,
      );
      return existing * 100 < max * passPercentage - 1e-9;
    });
    if (weakCo) weakCandidates.push({ student, weakCo });
  }
  const weakCount = Math.min(4, weakCandidates.length);
  if (weakCount < 3) {
    throw new Error(
      `Exam ${exam.id} has fewer than three students who can be made weak without changing saved marks. Stopping without writes.`,
    );
  }
  const weakCoByStudent = new Map(
    weakCandidates.slice(0, weakCount).map(({ student, weakCo }) => [
      normalize(student.register_no),
      weakCo,
    ]),
  );
  const tierByStudent = new Map();
  for (const { student } of weakCandidates.slice(0, weakCount)) {
    tierByStudent.set(normalize(student.register_no), "weak");
  }

  const remaining = rankedStudents.filter(
    (student) => !weakCoByStudent.has(normalize(student.register_no)),
  );
  const lowCount = Math.max(1, Math.floor(remaining.length * 0.17));
  const averageCount = Math.floor(remaining.length * 0.55);
  remaining.forEach((student, index) => {
    const tier =
      index < lowCount ? "low" :
      index < lowCount + averageCount ? "average" :
      "high";
    tierByStudent.set(normalize(student.register_no), tier);
  });

  const plannedByPair = new Map();
  let generatedCount = 0;
  for (const student of roster) {
    const registerNo = student.register_no;
    const tier = tierByStudent.get(normalize(registerNo));
    for (const question of questions) {
      const key = pairKey(registerNo, question.question_number);
      const saved = savedByPair.get(key);
      if (saved) {
        plannedByPair.set(key, {
          register_no: registerNo,
          question_id: question.id,
          question_number: question.question_number,
          obtained_mark: saved.obtained_mark,
          generated: false,
        });
        continue;
      }

      const random = seededRandom(
        stableHash(`${exam.id}|${normalize(registerNo)}|${question.id}|demo-v1`),
      );
      const weakCo = weakCoByStudent.get(normalize(registerNo));
      const max = Number(question.max_marks);
      let mark;
      if (weakCo === normalize(question.co_code)) {
        mark = 0;
      } else {
        const ranges = {
          weak: [0.18, 0.42],
          low: [0.25, 0.52],
          average: [0.54, 0.83],
          high: [0.80, 1],
        };
        const [minimum, maximum] = ranges[tier];
        mark = Math.round((minimum + random() * (maximum - minimum)) * max);
        if (tier !== "high" && random() < 0.025) mark = 0;
      }
      mark = Math.max(0, Math.min(max, mark));
      plannedByPair.set(key, {
        register_no: registerNo,
        question_id: question.id,
        question_number: question.question_number,
        obtained_mark: mark,
        generated: true,
      });
      generatedCount += 1;
    }
  }

  function coScore(student, co) {
    const coQuestions = questionsByCo.get(co);
    const obtained = coQuestions.reduce(
      (sum, question) =>
        sum + plannedByPair.get(pairKey(student.register_no, question.question_number)).obtained_mark,
      0,
    );
    const maximum = coQuestions.reduce((sum, question) => sum + Number(question.max_marks), 0);
    return { obtained, maximum };
  }

  const highCandidates = rankedStudents
    .filter((student) => !weakCoByStudent.has(normalize(student.register_no)))
    .sort((left, right) => {
      const tierOrder = { high: 0, average: 1, low: 2, weak: 3 };
      return tierOrder[tierByStudent.get(normalize(left.register_no))] -
        tierOrder[tierByStudent.get(normalize(right.register_no))];
    });
  for (const co of questionsByCo.keys()) {
    const attained = rankedStudents.some((student) => {
      const { obtained, maximum } = coScore(student, co);
      return obtained * 100 >= maximum * passPercentage - 1e-9;
    });
    if (attained) continue;

    const candidate = highCandidates.find((student) => {
      const coQuestions = questionsByCo.get(co);
      const possible = coQuestions.reduce((sum, question) => {
        const saved = savedByPair.get(pairKey(student.register_no, question.question_number));
        return sum + (saved ? saved.obtained_mark : Number(question.max_marks));
      }, 0);
      const maximum = coQuestions.reduce((sum, question) => sum + Number(question.max_marks), 0);
      return possible * 100 >= maximum * passPercentage - 1e-9;
    });
    if (!candidate) {
      throw new Error(
        `Exam ${exam.id} cannot produce an attained result for ${co} without changing existing marks. Stopping without writes.`,
      );
    }
    for (const question of questionsByCo.get(co)) {
      const key = pairKey(candidate.register_no, question.question_number);
      const planned = plannedByPair.get(key);
      if (planned.generated) planned.obtained_mark = Number(question.max_marks);
    }
  }

  const outcomeFlags = [];
  for (const student of roster) {
    for (const co of questionsByCo.keys()) {
      const { obtained, maximum } = coScore(student, co);
      outcomeFlags.push(obtained * 100 >= maximum * passPercentage - 1e-9 ? 1 : 0);
    }
  }
  if (!outcomeFlags.includes(1) || !outcomeFlags.includes(0)) {
    throw new Error(`Exam ${exam.id} would not contain both CO attainment outcomes; no writes will be sent.`);
  }
  for (const [registerNo, co] of weakCoByStudent) {
    const student = roster.find((row) => normalize(row.register_no) === registerNo);
    const { obtained, maximum } = coScore(student, co);
    if (obtained * 100 >= maximum * passPercentage - 1e-9) {
      throw new Error(`Exam ${exam.id} weak-student safeguard failed; no writes will be sent.`);
    }
  }

  return {
    exam,
    roster,
    questions,
    savedCount: savedByPair.size,
    missingCount: roster.length * questions.length - savedByPair.size,
    generatedCount,
    marks: [...plannedByPair.values()],
    weakStudents: [...weakCoByStudent.entries()].map(([registerNo, co]) => ({
      registerNo,
      co,
    })),
    tiers: [...tierByStudent.values()].reduce(
      (counts, tier) => ({ ...counts, [tier]: (counts[tier] ?? 0) + 1 }),
      {},
    ),
  };
}

function verifySavedMarks(savedMarks, plan) {
  if (!Array.isArray(savedMarks)) {
    throw new Error(`Exam ${plan.exam.id} marks response does not contain a marks array.`);
  }
  const expected = new Map(
    plan.marks.map((mark) => [
      pairKey(mark.register_no, mark.question_number),
      Number(mark.obtained_mark),
    ]),
  );
  const actual = new Map();
  for (const mark of savedMarks) {
    const key = pairKey(mark.register_no, mark.question_number);
    if (!expected.has(key) || actual.has(key)) {
      throw new Error(`Exam ${plan.exam.id} has unexpected or duplicate saved mark rows.`);
    }
    const value = Number(mark.obtained_mark);
    if (!Number.isFinite(value) || Math.abs(value - expected.get(key)) > 1e-9) {
      throw new Error(`Exam ${plan.exam.id} saved mark does not match the approved plan.`);
    }
    actual.set(key, value);
  }
  if (actual.size !== expected.size) {
    throw new Error(
      `Exam ${plan.exam.id} saved ${actual.size} marks; expected ${expected.size}.`,
    );
  }
}

function verifySavedMarksUnchanged(savedMarks, plan) {
  const initialMarks = new Map(
    plan.marks
      .filter((mark) => !mark.generated)
      .map((mark) => [
        pairKey(mark.register_no, mark.question_number),
        Number(mark.obtained_mark),
      ]),
  );
  if (!Array.isArray(savedMarks) || savedMarks.length !== initialMarks.size) {
    throw new Error(
      `Exam ${plan.exam.id} saved marks changed after preflight; refusing to overwrite newer entries.`,
    );
  }
  const currentMarks = new Map();
  for (const mark of savedMarks) {
    const key = pairKey(mark.register_no, mark.question_number);
    if (!initialMarks.has(key) || currentMarks.has(key) ||
        Math.abs(Number(mark.obtained_mark) - initialMarks.get(key)) > 1e-9) {
      throw new Error(
        `Exam ${plan.exam.id} saved marks changed after preflight; refusing to overwrite newer entries.`,
      );
    }
    currentMarks.set(key, Number(mark.obtained_mark));
  }
}

function verifyCalculation(calculation, plan, source) {
  if (!calculation || !Array.isArray(calculation.students) ||
      calculation.students.length !== EXPECTED_ROSTER_SIZE) {
    throw new Error(`${source} for exam ${plan.exam.id} is missing complete student CO results.`);
  }
  const outcomes = [];
  for (const student of calculation.students) {
    for (const result of Object.values(student.co_results ?? {})) {
      if (result.attainment !== 0 && result.attainment !== 1) {
        throw new Error(`${source} for exam ${plan.exam.id} contains an invalid attainment value.`);
      }
      outcomes.push(result.attainment);
    }
  }
  if (!outcomes.includes(1) || !outcomes.includes(0)) {
    throw new Error(`${source} for exam ${plan.exam.id} lacks attained or not-attained CO results.`);
  }
}

function showPlan(target, plans) {
  console.log(`Mode: ${APPLY_MODE ? "APPLY (confirmation required)" : "DRY RUN (no POST requests)"}`);
  console.log(
    `Target batch: ${target.batch.batch_name} (${target.batch.start_year}–${target.batch.end_year}, ID ${target.batch.id})`,
  );
  console.log(
    `Target class: ${target.department.code} (ID ${target.department.id}) / ` +
    `${target.year.name} (ID ${target.year.id}) / ` +
    `Section ${target.section.name} (ID ${target.section.id}); ` +
    `subject: ${target.subject.name} (ID ${target.subject.id}, semester ID ${target.subject.semester_id})`,
  );

  for (const plan of plans) {
    const total = plan.roster.length * plan.questions.length;
    const coCounts = plan.questions.reduce((counts, question) => {
      const co = normalize(question.co_code);
      counts[co] = (counts[co] ?? 0) + 1;
      return counts;
    }, {});
    console.log(
      `\nExam ID ${plan.exam.id} | ${normalize(plan.exam.exam_type)} | ${plan.exam.name}`,
    );
    console.log(
      `  roster: ${plan.roster.length}; questions: ${plan.questions.length}; ` +
      `existing marks: ${plan.savedCount}; missing marks: ${plan.missingCount}; ` +
      `total pairs: ${total}; CO pass percentage: ${plan.exam.pass_percentage}`,
    );
    console.log(
      `  configured questions: ${plan.questions.map((question) =>
        `${question.question_number}[${question.max_marks},${question.co_code}]`,
      ).join(" ")}`,
    );
    console.log(`  question counts by CO: ${JSON.stringify(coCounts)}`);
    console.log(`  planned performance groups: ${JSON.stringify(plan.tiers)}`);
    console.log(
      `  intentionally weak students: ${plan.weakStudents.map((item) => `${item.registerNo} (${item.co})`).join(", ")}`,
    );
    const sample = plan.marks.filter((mark) => mark.generated).slice(0, 10);
    if (sample.length) {
      console.log("  generated-mark sample (register, question, mark/max, CO):");
      for (const mark of sample) {
        const question = plan.questions.find((item) => item.id === mark.question_id);
        console.log(
          `    ${mark.register_no}, ${mark.question_number}, ${mark.obtained_mark}/${question.max_marks}, ${question.co_code}`,
        );
      }
    } else {
      console.log("  generated-mark sample: no missing pairs; saved marks will be resubmitted unchanged for calculation.");
    }
  }
}

async function confirmApply() {
  const input = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await input.question(
      "\nReview the target IDs, rosters, marks, and sample above. Type APPLY to save these marks: ",
    );
    return answer.trim() === "APPLY";
  } finally {
    input.close();
  }
}

async function main() {
  const target = await discoverTarget();
  const examPlans = [];

  for (const examType of EXPECTED_TYPES) {
    const listExam = exactlyOne(
      target.targetExams.filter((exam) => normalize(exam.exam_type) === examType),
      `${examType} target exam`,
    );
    const [detail, rosterResponse, questionResponse, savedResponse] = await Promise.all([
      request(`/exams/${listExam.id}`),
      request(`/exams/${listExam.id}/roster`),
      request(`/exams/${listExam.id}/questions`),
      request(`/exams/${listExam.id}/marks`),
    ]);
    verifyExamDetail(detail, target, examType);
    const roster = assertArray(rosterResponse, `Exam ${detail.id} roster`);
    const questionList = assertArray(questionResponse, `Exam ${detail.id} questions`);
    if (roster.length !== EXPECTED_ROSTER_SIZE) {
      throw new Error(
        `Exam ${detail.id} has ${roster.length} roster students; expected exactly ${EXPECTED_ROSTER_SIZE}. Stopping without writes.`,
      );
    }
    const registerNos = new Set(roster.map((student) => normalize(student.register_no)));
    if (registerNos.size !== EXPECTED_ROSTER_SIZE || roster.some((student) => !student.register_no)) {
      throw new Error(`Exam ${detail.id} roster has missing or duplicate register numbers.`);
    }
    const detailQuestionsById = new Map(
      (detail.questions ?? []).map((question) => [question.id, question]),
    );
    if (detailQuestionsById.size !== questionList.length ||
        questionList.some((question) => {
          const detailQuestion = detailQuestionsById.get(question.id);
          return !detailQuestion ||
            detailQuestion.question_number !== question.question_number ||
            Number(detailQuestion.max_marks) !== Number(question.max_marks) ||
            normalize(detailQuestion.co_code) !== normalize(question.co_code);
        })) {
      throw new Error(`Exam ${detail.id} detail and questions endpoints disagree.`);
    }
    verifyQuestionPattern(detail, questionList);
    if (!savedResponse || savedResponse.exam_id !== detail.id ||
        !Array.isArray(savedResponse.marks)) {
      throw new Error(`Exam ${detail.id} marks endpoint returned an unexpected response.`);
    }
    const plan = buildMarkPlan(detail, roster, questionList, savedResponse.marks);
    examPlans.push(plan);
  }

  if (new Set(examPlans.map((plan) => plan.exam.subject_id)).size !== 1 ||
      new Set(examPlans.map((plan) => plan.exam.semester_id)).size !== 1 ||
      examPlans.length !== EXPECTED_TYPES.length) {
    throw new Error("The three target exams do not share the exact target subject and semester.");
  }

  showPlan(target, examPlans);
  if (!APPLY_MODE) {
    console.log("\nDry run complete. No POST requests were sent and no marks were changed.");
    return;
  }
  if (!(await confirmApply())) {
    console.log("Confirmation did not match APPLY. No marks were saved.");
    return;
  }

  const latestMarks = await Promise.all(
    examPlans.map((plan) => request(`/exams/${plan.exam.id}/marks`)),
  );
  latestMarks.forEach((result, index) => {
    if (result.exam_id !== examPlans[index].exam.id) {
      throw new Error(`Exam ${examPlans[index].exam.id} returned a mismatched marks response.`);
    }
    verifySavedMarksUnchanged(result.marks, examPlans[index]);
  });

  let writesStarted = false;
  try {
    for (const plan of examPlans) {
      writesStarted = true;
      const result = await request(
        `/exams/${plan.exam.id}/marks?require_complete=true`,
        {
          method: "POST",
          body: {
            marks: plan.marks.map(({ register_no, question_id, question_number, obtained_mark }) => ({
              register_no,
              question_id,
              question_number,
              obtained_mark,
            })),
          },
        },
      );
      if (result.success !== true || result.exam_id !== plan.exam.id) {
        throw new Error(`POST for exam ${plan.exam.id} returned an unexpected result.`);
      }
      verifyCalculation(result.calculation_result, plan, "POST calculation");
      const savedAfter = await request(`/exams/${plan.exam.id}/marks`);
      verifySavedMarks(savedAfter.marks, plan);
      verifyCalculation(savedAfter.calculation_result, plan, "Saved calculation");
      console.log(
        `Verified exam ${plan.exam.id}: ${savedAfter.marks.length} saved marks, ` +
        `${savedAfter.calculation_result.students.length} students, attained and not-attained CO results.`,
      );
    }
  } catch (error) {
    if (writesStarted) {
      throw new Error(
        `${error.message} Some earlier marks requests may already be committed. ` +
        "Inspect only the three target exams with their GET marks endpoints before retrying.",
      );
    }
    throw error;
  }
  console.log("\nAll three target exams have complete, verified marks and CO calculations.");
}

main().catch((error) => {
  console.error(`\nERROR: ${error.message}`);
  process.exitCode = 1;
});
