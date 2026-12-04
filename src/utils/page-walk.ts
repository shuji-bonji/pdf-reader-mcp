/**
 * 文書のページを 1 ページずつ順に処理し、終わったページを解放する（#58）。
 *
 * 0.23.0 まで、全ページを回る処理は `Promise.all` でページを同時に開き、処理の後も
 * 解放していなかった。メモリーがページ数に応じて増え、3,700 ページの文書の
 * `summarize` は 3.7 GiB に達して OS に強制終了された（上限 50 MiB の内側の
 * 3,547 ページの文書でも 3.0 GiB）。1 ページずつ処理して解放すると、同じ文書の
 * 全ページの文字の抽出は 260〜310 MiB で済む。
 *
 * 🔴 ここを `Promise.all` に戻さない。速さの差は小さく、メモリーの差は 10 倍ある。
 */

/** ページが持つもののうち、ここで使うものだけ */
export interface ReleasablePage {
  /** そのページのために読み込んだもの（フォント・画像・オペレーターの一覧）を手放す */
  cleanup(): unknown;
}

/** 文書が持つもののうち、ここで使うものだけ */
export interface PageSource<P extends ReleasablePage> {
  getPage(pageNumber: number): Promise<P>;
}

/**
 * `pageNumbers` の順に 1 ページずつ `visit` を呼び、結果を同じ順で返す。
 *
 * - 同時に開くページは 1 つだけ
 * - `visit` が終わるたびに（投げたときも）そのページを解放する
 * - `visit` が投げたら、そこで止めて同じ例外を投げる（後ろのページは開かない）
 *
 * `visit` の戻り値に、ページが持つもの（オペレーターの一覧など）への参照を
 * 入れないこと。解放しても、参照が残っている分はメモリーに残る。
 */
export async function mapPagesInOrder<P extends ReleasablePage, R>(
  doc: PageSource<P>,
  pageNumbers: readonly number[],
  visit: (page: P, pageNumber: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (const pageNumber of pageNumbers) {
    const page = await doc.getPage(pageNumber);
    try {
      results.push(await visit(page, pageNumber));
    } finally {
      page.cleanup();
    }
  }
  return results;
}
