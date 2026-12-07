-- 职得辩 初始化。幂等：所有对象使用 IF NOT EXISTS。
CREATE TABLE IF NOT EXISTS sample_hosts (
  id TEXT PRIMARY KEY,
  job_title TEXT NOT NULL,
  company TEXT NOT NULL,
  industry TEXT NOT NULL,
  business_line TEXT NOT NULL,
  jd_text TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS analyses (
  id TEXT PRIMARY KEY,
  job_title TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  business_line TEXT NOT NULL DEFAULT '',
  jd_text TEXT NOT NULL,
  jd_hash TEXT NOT NULL,
  source_type TEXT NOT NULL,
  status TEXT NOT NULL,
  degraded INTEGER NOT NULL DEFAULT 0,
  degraded_reason TEXT,
  engine_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT,
  result_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analyses_hash ON analyses (jd_hash, engine_version);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  field_ref TEXT NOT NULL,
  quote TEXT NOT NULL,
  claim TEXT NOT NULL,
  mentioned INTEGER NOT NULL,
  confidence REAL NOT NULL,
  dropped INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_evidence_analysis ON evidence (analysis_id);

CREATE TABLE IF NOT EXISTS question_adoptions (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  question_id TEXT NOT NULL UNIQUE,
  adopted INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS choices (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  dilemma_id TEXT NOT NULL,
  chosen TEXT NOT NULL,
  chosen_at TEXT NOT NULL,
  UNIQUE (analysis_id, dilemma_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  verdict TEXT NOT NULL,
  verdict_by TEXT NOT NULL,
  user_note TEXT NOT NULL DEFAULT '',
  report_json TEXT NOT NULL,
  excluded_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_analysis ON reports (analysis_id);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  field_ref TEXT NOT NULL,
  rating TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_cases (
  id TEXT PRIMARY KEY,
  job_title TEXT NOT NULL,
  jd_text TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  golden_notes TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY,
  engine_version TEXT NOT NULL,
  case_count INTEGER NOT NULL,
  trace_rate REAL NOT NULL,
  hallucination_rate REAL NOT NULL,
  degrade_rate REAL NOT NULL,
  p95_duration_ms REAL NOT NULL,
  ran_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS survey_responses (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  channel TEXT NOT NULL,
  school TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT '',
  major TEXT NOT NULL DEFAULT '',
  self_class TEXT NOT NULL,
  recall_jobs_raw TEXT NOT NULL DEFAULT '',
  actions_json TEXT NOT NULL DEFAULT '[]',
  confidence INTEGER NOT NULL,
  want_to_know TEXT NOT NULL DEFAULT '',
  recall_count INTEGER NOT NULL DEFAULT 0,
  action_score INTEGER NOT NULL DEFAULT 0,
  behavioral_class TEXT NOT NULL,
  conflicting INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_survey_channel ON survey_responses(channel);
CREATE INDEX IF NOT EXISTS idx_survey_self_class ON survey_responses(self_class);
