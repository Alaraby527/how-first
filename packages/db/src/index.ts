import { DatabaseSync, type SqliteDatabase } from './sqlite.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeSurveyResponse, surveyResponseSchema, type SurveyResponse } from '@zhidebian/contracts';
import type {
  Analysis,
  CounterHint,
  DilemmaChoice,
  Evidence,
  ExclusionReport,
  FeedbackItem,
  SampleHost,
} from '@zhidebian/contracts';

export interface StoredResult {
  analysis: Analysis;
  card: import('@zhidebian/contracts').RealityCard;
  evidence: Evidence[];
  questions: import('@zhidebian/contracts').ReverseQuestion[];
  dilemmas: import('@zhidebian/contracts').Dilemma[];
  choices: DilemmaChoice[];
  hints: CounterHint[];
  report: ExclusionReport | null;
}

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = resolve(here, '../migrations/0001_init.sql');

export function defaultDbPath(): string {
  return process.env.DB_PATH ?? resolve(here, '../../../data/zhidebian.db');
}

export interface EvidenceStats {
  total: number;
  traceable: number;
  dropped: number;
  mentionedFalse: number;
}

export interface Db {
  raw: SqliteDatabase;
  writable: boolean;
  openError: string | null;
  insertAnalysis: (result: StoredResult, droppedEvidence: Evidence[]) => void;
  findByHash: (jdHash: string, engineVersion: string) => StoredResult | null;
  getAnalysis: (id: string) => StoredResult | null;
  listRecentAnalyses: (limit: number) => Analysis[];
  upsertChoice: (analysisId: string, choice: DilemmaChoice) => void;
  getChoices: (analysisId: string) => DilemmaChoice[];
  saveHints: (analysisId: string, hints: CounterHint[]) => void;
  getHints: (analysisId: string) => CounterHint[];
  saveReport: (report: ExclusionReport) => void;
  getReport: (analysisId: string) => ExclusionReport | null;
  setQuestionAdopted: (analysisId: string, questionId: string, adopted: boolean) => void;
  getAdoptions: (analysisId: string) => Record<string, boolean>;
  addFeedback: (item: FeedbackItem) => void;
  listFeedback: (analysisId: string) => FeedbackItem[];
  saveSurveyResponse: (response: SurveyResponse) => void;
  listSurveyResponses: () => SurveyResponse[];
  countSurveyResponses: () => number;
  seedSamples: (samples: SampleHost[]) => void;
  countAnalyses: () => number;
  countEvidence: (analysisId: string) => EvidenceStats;
}

export function openDb(dbPath: string = defaultDbPath()): Db {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec(readFileSync(MIGRATION_PATH, 'utf8'));

  const parse = (json: string): StoredResult => JSON.parse(json) as StoredResult;

  const getHints = (analysisId: string): CounterHint[] => {
    const row = raw
      .prepare('SELECT result_json FROM analyses WHERE id = $id')
      .get({ id: analysisId }) as { result_json: string } | undefined;
    if (!row) return [];
    return parse(row.result_json).hints;
  };

  const getReport: Db['getReport'] = (analysisId) => {
    const row = raw
      .prepare('SELECT report_json FROM reports WHERE analysis_id = $id ORDER BY created_at DESC LIMIT 1')
      .get({ id: analysisId }) as { report_json: string } | undefined;
    return row ? (JSON.parse(row.report_json) as ExclusionReport) : null;
  };

  const api: Db = {
    raw,
    writable: true,
    openError: null,
    insertAnalysis(result, droppedEvidence) {
      const { analysis } = result;
      raw
        .prepare(
          `INSERT OR REPLACE INTO analyses
           (id, job_title, company, industry, business_line, jd_text, jd_hash, source_type, status,
            degraded, degraded_reason, engine_version, created_at, duration_ms, failure_reason, result_json)
           VALUES ($id,$jobTitle,$company,$industry,$businessLine,$jdText,$jdHash,$sourceType,$status,
            $degraded,$degradedReason,$engineVersion,$createdAt,$durationMs,$failureReason,$resultJson)`,
        )
        .run({
          id: analysis.id,
          jobTitle: analysis.jobTitle,
          company: analysis.company,
          industry: analysis.industry,
          businessLine: analysis.businessLine,
          jdText: analysis.jdText,
          jdHash: analysis.jdHash,
          sourceType: analysis.sourceType,
          status: analysis.status,
          degraded: analysis.degraded ? 1 : 0,
          degradedReason: analysis.degradedReason,
          engineVersion: analysis.engineVersion,
          createdAt: analysis.createdAt,
          durationMs: analysis.durationMs,
          failureReason: analysis.failureReason,
          resultJson: JSON.stringify(result),
        });

      const insertEvidence = raw.prepare(
        `INSERT OR REPLACE INTO evidence (id, analysis_id, field_ref, quote, claim, mentioned, confidence, dropped)
         VALUES ($id,$analysisId,$fieldRef,$quote,$claim,$mentioned,$confidence,$dropped)`,
      );
      for (const item of result.evidence) {
        insertEvidence.run({
          id: item.id,
          analysisId: item.analysisId,
          fieldRef: item.fieldRef,
          quote: item.quote,
          claim: item.claim,
          mentioned: item.mentioned ? 1 : 0,
          confidence: item.confidence,
          dropped: 0,
        });
      }
      for (const item of droppedEvidence) {
        insertEvidence.run({
          id: item.id,
          analysisId: item.analysisId,
          fieldRef: item.fieldRef,
          quote: item.quote,
          claim: item.claim,
          mentioned: 0,
          confidence: item.confidence,
          dropped: 1,
        });
      }
    },
    findByHash(jdHash, engineVersion) {
      const row = raw
        .prepare(
          'SELECT result_json FROM analyses WHERE jd_hash = $jdHash AND engine_version = $engineVersion ORDER BY created_at DESC LIMIT 1',
        )
        .get({ jdHash, engineVersion }) as { result_json: string } | undefined;
      return row ? parse(row.result_json) : null;
    },
    getAnalysis(id) {
      const row = raw.prepare('SELECT result_json FROM analyses WHERE id = $id').get({ id }) as
        | { result_json: string }
        | undefined;
      if (!row) return null;
      const result = parse(row.result_json);
      result.choices = api.getChoices(id);
      const adoptions = api.getAdoptions(id);
      result.questions = (result.questions ?? []).map((question) => ({
        ...question,
        adopted: adoptions[question.id] ?? question.adopted,
      }));
      result.hints = getHints(id);
      result.report = getReport(id);
      return result;
    },
    listRecentAnalyses(limit) {
      const rows = raw
        .prepare('SELECT result_json FROM analyses ORDER BY created_at DESC LIMIT $limit')
        .all({ limit }) as Array<{ result_json: string }>;
      return rows.map((row) => parse(row.result_json).analysis);
    },
    upsertChoice(analysisId, choice) {
      raw
        .prepare(
          `INSERT INTO choices (id, analysis_id, dilemma_id, chosen, chosen_at)
           VALUES ($id,$analysisId,$dilemmaId,$chosen,$chosenAt)
           ON CONFLICT (analysis_id, dilemma_id) DO UPDATE SET chosen = excluded.chosen, chosen_at = excluded.chosen_at`,
        )
        .run({
          id: choice.id,
          analysisId,
          dilemmaId: choice.dilemmaId,
          chosen: choice.chosen,
          chosenAt: choice.chosenAt,
        });
    },
    getChoices(analysisId) {
      const rows = raw
        .prepare('SELECT id, dilemma_id, chosen, chosen_at FROM choices WHERE analysis_id = $id ORDER BY chosen_at')
        .all({ id: analysisId }) as Array<{ id: string; dilemma_id: string; chosen: 'A' | 'B'; chosen_at: string }>;
      return rows.map((row) => ({
        id: row.id,
        dilemmaId: row.dilemma_id,
        chosen: row.chosen,
        chosenAt: row.chosen_at,
      }));
    },
    saveHints(analysisId, hints) {
      const stored = raw.prepare('SELECT result_json FROM analyses WHERE id = $id').get({ id: analysisId }) as
        | { result_json: string }
        | undefined;
      if (!stored) return;
      const result = parse(stored.result_json);
      result.hints = hints;
      raw.prepare('UPDATE analyses SET result_json = $json WHERE id = $id').run({
        json: JSON.stringify(result),
        id: analysisId,
      });
    },
    getHints,
    saveReport(report) {
      raw
        .prepare(
          `INSERT OR REPLACE INTO reports (id, analysis_id, verdict, verdict_by, user_note, report_json, excluded_json, created_at)
           VALUES ($id,$analysisId,$verdict,$verdictBy,$userNote,$reportJson,$excludedJson,$createdAt)`,
        )
        .run({
          id: report.id,
          analysisId: report.analysisId,
          verdict: report.verdict,
          verdictBy: report.verdictBy,
          userNote: report.userNote,
          reportJson: JSON.stringify(report),
          excludedJson: JSON.stringify(report.excluded),
          createdAt: report.createdAt,
        });
      const stored = raw.prepare('SELECT result_json FROM analyses WHERE id = $id').get({ id: report.analysisId }) as
        | { result_json: string }
        | undefined;
      if (stored) {
        const result = parse(stored.result_json);
        result.report = report;
        raw.prepare('UPDATE analyses SET result_json = $json WHERE id = $id').run({
          json: JSON.stringify(result),
          id: report.analysisId,
        });
      }
    },
    getReport,
    setQuestionAdopted(analysisId, questionId, adopted) {
      raw
        .prepare(
          `INSERT INTO question_adoptions (id, analysis_id, question_id, adopted, updated_at)
           VALUES ($id,$analysisId,$questionId,$adopted,$updatedAt)
           ON CONFLICT (question_id) DO UPDATE SET adopted = excluded.adopted, updated_at = excluded.updated_at`,
        )
        .run({
          id: `${analysisId}-adopt-${questionId}`,
          analysisId,
          questionId,
          adopted: adopted ? 1 : 0,
          updatedAt: new Date().toISOString(),
        });
    },
    getAdoptions(analysisId) {
      const rows = raw
        .prepare('SELECT question_id, adopted FROM question_adoptions WHERE analysis_id = $id')
        .all({ id: analysisId }) as Array<{ question_id: string; adopted: number }>;
      const map: Record<string, boolean> = {};
      for (const row of rows) map[row.question_id] = row.adopted === 1;
      return map;
    },
    addFeedback(item) {
      raw
        .prepare(
          'INSERT INTO feedback (id, analysis_id, field_ref, rating, comment, created_at) VALUES ($id,$analysisId,$fieldRef,$rating,$comment,$createdAt)',
        )
        .run({
          id: item.id,
          analysisId: item.analysisId,
          fieldRef: item.fieldRef,
          rating: item.rating,
          comment: item.comment,
          createdAt: new Date().toISOString(),
        });
    },
    listFeedback(analysisId) {
      const rows = raw
        .prepare('SELECT id, analysis_id, field_ref, rating, comment FROM feedback WHERE analysis_id = $id')
        .all({ id: analysisId }) as Array<{
        id: string;
        analysis_id: string;
        field_ref: string;
        rating: string;
        comment: string;
      }>;
      return rows.map((row) => ({
        id: row.id,
        analysisId: row.analysis_id,
        fieldRef: row.field_ref,
        rating: row.rating as FeedbackItem['rating'],
        comment: row.comment,
      }));
    },
    seedSamples(samples) {
      const stmt = raw.prepare(
        `INSERT OR REPLACE INTO sample_hosts (id, job_title, company, industry, business_line, jd_text, display_order)
         VALUES ($id,$jobTitle,$company,$industry,$businessLine,$jdText,$displayOrder)`,
      );
      for (const sample of samples) {
        stmt.run({
          id: sample.id,
          jobTitle: sample.jobTitle,
          company: sample.company,
          industry: sample.industry,
          businessLine: sample.businessLine,
          jdText: sample.jdText,
          displayOrder: sample.displayOrder,
        });
      }
    },
    countAnalyses() {
      const row = raw.prepare('SELECT COUNT(*) AS n FROM analyses').get() as { n: number };
      return row.n;
    },
    countEvidence(analysisId) {
      const row = raw
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN mentioned = 1 AND dropped = 0 THEN 1 ELSE 0 END) AS traceable,
                  SUM(CASE WHEN dropped = 1 THEN 1 ELSE 0 END) AS dropped,
                  SUM(CASE WHEN mentioned = 0 THEN 1 ELSE 0 END) AS mentionedFalse
           FROM evidence WHERE analysis_id = $id`,
        )
        .get({ id: analysisId }) as {
        total: number;
        traceable: number | null;
        dropped: number | null;
        mentionedFalse: number | null;
      };
      return {
        total: row.total,
        traceable: row.traceable ?? 0,
        dropped: row.dropped ?? 0,
        mentionedFalse: row.mentionedFalse ?? 0,
      };
    },
    saveSurveyResponse(response) {
      // 判定结果在写入时落库（而不是查询时现算）：这样口径变了能通过重算发现，
      // 也不会因为后来改了判定规则而让历史数据"悄悄变了意思"。
      const coding = codeSurveyResponse(response);
      raw
        .prepare(
          `INSERT OR REPLACE INTO survey_responses
           (id, created_at, channel, school, grade, major, self_class, recall_jobs_raw, actions_json,
            confidence, want_to_know, recall_count, action_score, behavioral_class, conflicting, raw_json)
           VALUES ($id, $createdAt, $channel, $school, $grade, $major, $selfClass, $recallJobsRaw, $actionsJson,
            $confidence, $wantToKnow, $recallCount, $actionScore, $behavioralClass, $conflicting, $rawJson)`,
        )
        .run({
          id: response.id,
          createdAt: response.createdAt,
          channel: response.channel,
          school: response.school,
          grade: response.grade,
          major: response.major,
          selfClass: response.selfClass,
          recallJobsRaw: response.recallJobsRaw,
          actionsJson: JSON.stringify(response.actions),
          confidence: response.confidence,
          wantToKnow: response.wantToKnow,
          recallCount: coding.recallCount,
          actionScore: coding.actionScore,
          behavioralClass: coding.behavioralClass,
          conflicting: coding.conflicting ? 1 : 0,
          rawJson: JSON.stringify(response),
        });
    },
    listSurveyResponses() {
      const rows = raw
        .prepare('SELECT raw_json FROM survey_responses ORDER BY created_at ASC')
        .all() as Array<{ raw_json: string }>;
      return rows
        .map((row) => surveyResponseSchema.safeParse(JSON.parse(row.raw_json)))
        .filter((parsed) => parsed.success)
        .map((parsed) => (parsed as { data: SurveyResponse }).data);
    },
    countSurveyResponses() {
      const row = raw.prepare('SELECT COUNT(*) AS c FROM survey_responses').get() as { c: number };
      return row.c;
    },
  };

  return api;
}

export function tryOpenDb(dbPath?: string): { db: Db; writable: boolean } {
  try {
    const db = openDb(dbPath);
    db.raw.prepare('SELECT 1 AS ok').get();
    return { db, writable: true };
  } catch (error) {
    // E8：数据库不可用 → 内存降级，功能照常但结果不落库，并在 /api/health 暴露。
    const db = openDb(':memory:');
    db.writable = false;
    db.openError = (error as Error).message;
    return { db, writable: false };
  }
}
