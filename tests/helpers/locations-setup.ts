/**
 * テスト全体の準備: 0.35.0 から、ファイルのパスを伴うツールの呼び出しには読める場所の設定が要る。
 * 既存のテストが使う一時ディレクトリとリポジトリを入力の置き場所（PDF_INPUT_DIRS）にする。
 * 期待値は変えない。手元の設定ファイル（~/.config/pdf-agent-stack/config.json）は読まない。
 */
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

process.env.PDF_INPUT_DIRS = [tmpdir(), resolve(import.meta.dirname, '..', '..')].join(delimiter);
delete process.env.PDF_OUTPUT_DIR;
process.env.PDF_AGENT_STACK_CONFIG = join(tmpdir(), 'pdf-reader-test-no-such-config.json');
