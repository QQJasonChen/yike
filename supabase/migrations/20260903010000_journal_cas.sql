-- 跨裝置的 compare-and-set（Codex 上架前互審第 6 輪 P0-2）。
--
-- 上一支 migration 的 client_id/client_rev 只擋得住「同一台裝置的過期寫入」。
-- Codex 指出的破口是 A→B→A：那一列只記得「最後一個寫入者」的版號，
--   A pull 到 S0 → B 推 B1 → A 推 A1
-- 因為 client_id 不同，trigger 放行 A1，B 剛寫好的內容就這樣沒了；
-- 而 A 在 pull 的當下還看不到 B1，所以連衝突副本都留不下來。
--
-- 修法是不看裝置、只看「你是根據哪個版本改的」：
-- 客戶端送出它上次看到的 updated_at（base_updated_at），
-- 跟資料庫現值對不上就整筆不寫。前端因此不會清 dirty，
-- 下一輪會先 pull（這時看得到對方的版本，會留衝突副本）再重推。
--
-- 已知限制（誠實記錄）：base_updated_at 為 NULL 時放行。
-- 這是為了不讓還沒更新的舊 App／舊分頁完全推不上去——它們根本不送這個欄位。
-- 轉換期內舊客戶端仍是「後到者勝」；等使用者更新完就自然收斂。

alter table public.journal add column if not exists base_updated_at timestamptz;

create or replace function public.journal_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    -- ① compare-and-set：不分裝置。你根據的版本不是現在的版本 → 整筆不寫。
    if new.base_updated_at is not null and new.base_updated_at <> old.updated_at then
      return null;
    end if;
    -- ② 同一台裝置的過期請求（逾時後晚一步 commit、或另一個分頁的舊版本後到）。
    -- 用嚴格小於，不是小於等於：ON CONFLICT DO UPDATE 時，沒送這兩個欄位的舊客戶端
    -- new.client_rev 會等於 old.client_rev，用 <= 會把它們全部永久擋死。
    -- 真正的過期寫入版號一定嚴格較小（nextClientRev 是嚴格遞增的）。
    if new.client_id is not null
       and old.client_id is not null
       and new.client_id = old.client_id
       and new.client_rev is not null
       and old.client_rev is not null
       and new.client_rev < old.client_rev then
      return null;
    end if;
    -- 檢查完才清掉。**不能**在 INSERT 階段清：
    -- `insert … on conflict do update set … = excluded.…` 的 excluded 是
    -- BEFORE INSERT 觸發器跑完之後的那一列，提早清掉等於把要比對的值自己刪了，
    -- 護欄看起來有裝，實際永遠是 NULL、永遠放行（實測 A 的過期寫入照樣落庫）。
    new.base_updated_at := null; -- 只是這次請求的參數，不留在資料列裡
  end if;
  -- updated_at 一律由伺服器決定。客戶端時鐘設錯不能污染排序基準。
  new.updated_at := now();
  return new;
end;
$$;
