-- 伺服器端的「過期寫入」護欄（Codex 上架前互審第 5 輪 P0-1／P0-2）。
--
-- 前一輪我把逾時從 Promise.race 改成 AbortController，宣稱「逾時會取消請求，
-- 所以舊的寫入不可能後到」。這句話對瀏覽器成立，對資料庫不成立：
-- 請求一旦進了 PostgREST／Postgres，client 斷線之後 backend 仍可能把它跑完並 commit。
-- 兩個分頁也各有各的記憶體佇列（syncChain 是 module-level），彼此完全不互斥。
-- 兩種情況都會讓「較舊的版本晚一步蓋掉較新的版本」，而本機的 dirty 已被清掉，
-- 那份較新的內容從此不會再被推上去。
--
-- 修法：每筆寫入帶上 client_id（裝置）與 client_rev（該裝置對該 key 的單調版號）。
-- 同一台裝置的版號倒退就整筆不寫，PostgREST 也不會把它列進 returning，
-- 前端因此不會清掉 dirty，下一次同步會用更高的版號重推。
--
-- 只擋「同一台裝置」。跨裝置不比版號——那是另一回事，由前端的衝突副本處理
-- （兩台都改過同一天時，雲端那份會另存成本機副本，不會無聲消失）。

alter table public.journal add column if not exists client_id text;
alter table public.journal add column if not exists client_rev bigint;

create or replace function public.journal_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE'
     and new.client_id is not null
     and old.client_id is not null
     and new.client_id = old.client_id
     and new.client_rev is not null
     and old.client_rev is not null
     and new.client_rev <= old.client_rev then
    return null; -- 同一台裝置的過期請求：整筆不寫，也不會出現在 returning 裡
  end if;
  -- updated_at 一律由伺服器決定。客戶端時鐘設錯不能污染排序基準。
  new.updated_at := now();
  return new;
end;
$$;
