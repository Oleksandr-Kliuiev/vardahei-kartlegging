import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';

export interface EditorVersion {
  id: string;
  template_id: string;
  label: string;
  version_no: number;
  status: string;
  created_at?: string;
  published_at?: string | null;
  content_hash: string;
  content: TemplateContent;
  required_languages: string[];
  translation_acceptance: Record<string, unknown>;
  /** What each language was approved on (2.16): the texts at the last approval, by text key. */
  acceptance_basis?: Record<string, ApprovalBasis | undefined>;
  published_by?: string | null;
  /** Names of who approved and published, by the id AuditLog keeps. */
  people?: Record<string, string>;
  /** Every question id any version of the survey has used (2.18). */
  used_ids?: string[];
  /** Of a published version: the locked questions the versions before it had and it does without (2.44). */
  frozen_before?: Question[];
}
/** A deleted draft in «Papirkorg» (2.19). */
export interface TrashedDraft {
  id: string;
  template_id: string;
  version_no: number;
  audience: string;
  title: string;
  question_count: number;
  deleted_at: string;
  deleted_by: string | null;
  can_restore: boolean;
}
export interface ApprovalBasis {
  at: string;
  by: string;
  texts: Record<string, Partial<Record<'nn' | 'en' | 'nb', string>>>;
}

export interface VersionSummary {
  id: string;
  label: string;
  version_no: number;
  status: string;
  created_at?: string;
  published_at?: string | null;
  /** The name of who published it. */
  published_by?: string | null;
  /** Rounds that use this version. */
  rounds?: number;
}
/** A survey in the library (2.16), as `GET /api/admin/surveys` lists them. */
export interface SurveySummary {
  id: string;
  key: string;
  audience: string;
  title?: string;
  /** A name given in Varde (11.11); null when the survey goes by its version's title. */
  name?: string | null;
  /** The title inside the latest version: what respondents and clients read. */
  content_title?: string | null;
  question_count?: number;
  languages?: string[];
  rounds?: number;
  /** Conversation rounds on any of its versions (11.11). */
  interview_rounds?: number;
  /** Drafts of it in the trash: deleting the whole survey takes them too (15.12). */
  trashed?: number;
  /** The open draft and what is left before it can be published. */
  draft?: {
    id: string;
    version_no: number;
    left: number;
    /** Texts still to be translated, in the language that lacks most. */
    missing?: { lang: string; texts: number } | null;
  } | null;
  /** The number of the next draft: after every version, also one in the trash. */
  next_version_no?: number;
  versions: VersionSummary[];
}

export const AUDIENCE: Record<string, string> = {
  client_survey: 'Undersøking hos kundar',
  seminar_live: 'Spørsmål på seminaret',
  seminar_after: 'Etter seminaret',
  interview: 'Samtale med nøkkelpersonar',
};
