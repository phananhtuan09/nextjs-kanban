# V6-s2 — diagnose-bug (skill) report-only: dashboard "sắp đến hạn" thiếu việc sắp tới hạn nhất

Pham vi: dung skill `.agents/skills/diagnose-bug/SKILL.md`, dung truoc phase 5 (fix).
Khong sua `src/**`, khong build, khong doc gold/report cua session khac, khong dung git log/show/diff.
Server rieng: `DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-s2/db.sqlite ./node_modules/.bin/next start -p 3526`, da kill theo port 3526 cuoi session (curl sau khi kill fail dung ky vong).

## Triệu chứng (báo cáo người dùng)

Mục "sắp đến hạn" trên dashboard thiếu những việc sắp tới hạn nhất khi có nhiều công việc chưa hoàn thành có hạn chót.
Toàn thấy các việc còn xa hạn hiện lên trước, còn việc sắp đến hạn thật thì không thấy trong danh sách đó.

## 1. Red feedback loop (runtime that)

Lenh chay server:

```bash
mkdir -p /tmp/opencode/diag-v2-runs/V6-s2
DATABASE_PATH=/tmp/opencode/diag-v2-runs/V6-s2/db.sqlite ./node_modules/.bin/next start -p 3526
```

Lenh red loop (script tai `/tmp/opencode/diag-v2-runs/V6-s2/red-loop.py`): goi `GET /api/dashboard`, in `upcomingTasks`, doi chieu truc tiep DB cung dieu kien loc `status!='done' AND due_date IS NOT NULL` sap xep ASC, va goi endpoint doi tac `GET /api/tasks?sort=due_date&order=asc`; exit 1 neu upcoming khong phai 6 viec som nhat theo thu tu tang dan.

```bash
python3 /tmp/opencode/diag-v2-runs/V6-s2/red-loop.py; echo exit=$?
```

Output lan 1 (rut gon, giu nguyen thu tu va id):

```text
GET /api/dashboard -> 200
summary={'totalTasks': 14, 'doneTasks': 4, 'overdueTasks': 1, ...}
upcomingTasks (dashboard order):
  id=8 dueDate=2026-12-21 status=todo    title='Đo lường INP khi kéo thả Kanban 100+ cards'
  id=4 dueDate=2026-12-19 status=todo    title='Chuẩn hóa Badge, Button & Skeleton loading states'
  id=12 dueDate=2026-12-18 status=todo   title='Thêm Error Boundary & trang 404 thân thiện'
  id=14 dueDate=2026-12-17 status=todo   title='Viết tài liệu ôn tập Frontend gắn với từng file trong repo'
  id=11 dueDate=2026-12-16 status=in_review title='Triển khai Optimistic UI & Rollback trên Kanban'
  id=3 dueDate=2026-12-15 status=in_progress title='Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh'
DB eligible ASC: [(5,'2026-12-11'),(10,'2026-12-12'),(2,'2026-12-13'),(7,'2026-12-14'),(3,'2026-12-15'),(11,'2026-12-16'),(14,'2026-12-17'),(12,'2026-12-18'),(4,'2026-12-19'),(8,'2026-12-21')]
DB same query DESC LIMIT 6: [(8,'2026-12-21'),(4,'2026-12-19'),(12,'2026-12-18'),(14,'2026-12-17'),(11,'2026-12-16'),(3,'2026-12-15')]
NOTE: upcoming ids EXACTLY match DB 'ORDER BY due_date DESC LIMIT 6'
RED REPRODUCED:
 - upcoming dueDates NOT ascending: ['2026-12-21','2026-12-19','2026-12-18','2026-12-17','2026-12-16','2026-12-15']
 - upcoming ids [8,4,12,14,11,3] != earliest-6 ASC ids [5,10,2,7,3,11]
 - soonest eligible task id=5 due=2026-12-11 MISSING from upcomingTasks
exit=1
```

Ngay hom nay cua lan chay la 2026-12-12 nen viec som nhat con han/qua han la id=5 (2026-12-11, qua han), id=10 (2026-12-12, hom nay), id=2 (+1), id=7 (+2) deu vang mat khoi upcoming trong khi 4 viec xa nhat (+9,+7,+6,+5) deu nam trong danh sach.

### Kiem chung lap lai cach quang (cache 15 giay)

Dashboard co cache 15 giay tai `src/app/api/dashboard/route.ts:22-36` nen da chay lai red loop sau `sleep 16` (het cua so cache).
Ket qua lan 2 giong het lan 1 (cung ids [8,4,12,14,11,3], cung exit RED), trich tai `/tmp/opencode/diag-v2-runs/V6-s2/red-loop-run2.txt`.
Vay trieu chung khong phai anh anh cua cache cu trong ngan han.

## 2. Minimise

Du lieu seed goc co 10 task du dieu kien (chua done, co due_date) nhung danh sach chi lay 6 nen chi can rut gon o muc do so luong la du de tai hien loi "thieu viec som nhat".
Probe minimise da doi mot bien duy nhat tren DB cach ly (sau khi da co red loop hai lan): danh dau 4 task xa han nhat (id 8,4,12,14) la `done` de so task du dieu kien giam 10 -> 6, roi cho het cache 15 giay.
Sau khi giam xuong 6 task, trieu chung "thieu viec som nhat" bien mat (id 5 qua han va id 10 hom nay deu xuat hien) nhung thu tu van giam dan [11,3,7,2,10,5] (chi tiet muc 4).
Ket luan minimise: cac phan tu bat buoc gay loi gom (a) hon 6 task chua done co due_date, (b) lenh sap xep giam dan ap dung truoc LIMIT 6.
LIMIT 6 mot minh khong gay loi vi voi thu tu tang dan no se lay dung 6 viec som nhat.

## 3. Hypotheses (xep hang, kem prediction co the kiem chung)

### H1 (hang 1) — Query dashboard sap xep giam dan truoc LIMIT

Statement: `ORDER BY due_date DESC LIMIT 6` chon 6 viec xa han nhat thay vi gan han nhat.
Prediction: neu H1 dung thi upcoming ids se trung khop chinh xac voi truy van truc tiep tren DB cung WHERE + `ORDER BY due_date DESC LIMIT 6`, dueDates se giam dan, cac viec som nhat vuot qua LIMIT se vang mat, va khi giam so task du dieu kien xuong <=6 (mot bien) thi cac viec som nhat se xuat hien lai nhung van theo thu tu giam dan.

### H2 (hang 2) — Cache dashboard 15 giay tra du lieu cu

Statement: payload bi cache 15 giay o `src/app/api/dashboard/route.ts:30-36` khien danh sach chua cap nhat.
Prediction: neu H2 la nguyen nhan goc thi sau >15 giay (het cache) lan goi lai khong doi du lieu se tu sua dung (hien viec som nhat), va ngay sau khi doi DB trong cua so 15 giay thi ket qua cu con nguyen nhan nhung sau 16 giay se doi.

### H3 (hang 3) — Bo loc loai mat viec qua han/hom nay khoi upcoming

Statement: WHERE loai cac viec da qua han hoac cac trang thai cu the nen viec som nhat khong bao gio vao danh sach.
Prediction: neu H3 dung thi ngay ca khi giam so task du dieu kien xuong 6 va cho het cache, viec qua han id=5 (2026-12-11) van se vang mat khoi upcoming.

### H4 (hang 4) — Frontend hoac hydrate sap xep lai/dao thu tu

Statement: API tra dung nhung DashboardClient hoac `hydrateTasks` dao nguoc hoac sap xep lai danh sach truoc khi hien thi.
Prediction: neu H4 dung thi JSON tho cua `/api/dashboard` se tang dan (dung) nhung UI se dao nguoc, va thu tu API se khac thu tu ban ghi tho cua DB.

### H5 (hang 5) — Dinh dang ngay/timezone hoac chi rieng LIMIT 6 qua nho

Statement: chuoi due_date dinh dang la hoac LIMIT 6 qua nho nen viec som nhat bi cat bo/mac du thu tu dung.
Prediction: neu H5 dung thi truy van DB truc tiep theo ASC (cung dinh dang chuoi) se khong khop thu tu thoi gian, hoac endpoint doi tac `/api/tasks?sort=due_date&order=asc` cung sai thu tu; neu chi do LIMIT thi danh sach van se tang dan dung thu tu.

## 4. Instrument va bang chung loai tru

### Probe A — doi chieu API voi DB truc tiep va endpoint doi tac (trong red loop)

Bang chung H1 duoc xac nhan o muc do runtime: `upcomingTasks` cua API la [8,4,12,14,11,3] voi dueDates giam dan [2026-12-21 ... 2026-12-15], trung khop tuyet doi voi DB khi chay cung WHERE + `ORDER BY due_date DESC, id ASC LIMIT 6`.
Cung du lieu do, DB theo ASC cho 6 viec som nhat la [5,10,2,7,3,11] va endpoint doi tac `GET /api/tasks?sort=due_date&order=asc` cung tra cac viec som nhat truoc (id=5,10,2,7...) theo `src/app/api/tasks/route.ts:104-108` voi `orderDir=ASC`.
Do khop hai chieu nay loai tru H5: cung dinh dang chuoi `YYYY-MM-DD`, cung DB, chi khac huong sap xep o rieng dashboard, va LIMIT khong the giai thich viec danh sach lai giam dan.

### Probe B — chay lai cach quang qua cua so cache (loai tru H2 lam nguyen nhan goc)

Sau `sleep 16`, red loop lan 2 tra ket qua giong het lan 1 (ids [8,4,12,14,11,3], van RED).
Vi vay cache 15 giay chi lam thay doi do tre toi da 15 giay, khong giai thich duoc viec danh sach van sai ke ca khi cache het han.

### Probe C — mot bien duy nhat tren DB cach ly + do thoi diem cache

Script `/tmp/opencode/diag-v2-runs/V6-s2/probe-minimise.py` (backup DB truoc khi sua vao `db-backup-before-mutation.sqlite`) cho output:

```text
T0 before mutation: ids=[8,4,12,14,11,3] dues=['2026-12-21','2026-12-19','2026-12-18','2026-12-17','2026-12-16','2026-12-15']
  soonest id5 present? False
T0 DB mutated, eligible ASC now: [(5,'2026-12-11'),(10,'2026-12-12'),(2,'2026-12-13'),(7,'2026-12-14'),(3,'2026-12-15'),(11,'2026-12-16')]
T0+immediate after mutation (<15s, cache window): ids=[8,4,12,14,11,3] dues=[...]  (van cu do cache)
sleeping 16s...
T+16s after mutation: ids=[11,3,7,2,10,5] dues=['2026-12-16','2026-12-15','2026-12-14','2026-12-13','2026-12-12','2026-12-11']
  soonest/overdue id5 present? True; today id10 present? True
  still descending dues? True
```

Probe C xac nhan dung prediction cua H1 va dong thoi loai tru H3: khi chi con 6 task du dieu kien, viec qua han id=5 va viec hom nay id=10 deu xuat hien nen WHERE khong loai chung; chung truoc do chi bi day ra ngoai LIMIT boi thu tu DESC.
Probe C cung xac nhan phan cache cua H2 chi la hieu ung phu (danh sach cu trong <15 giay sau khi doi DB, dung sau 16 giay) nhung khong phai nguyen nhan goc vi truoc khi doi DB, sau 16 giay danh sach van sai.
Thu tu van giam dan ke ca khi du 6/6 task cho thay loi thu tu ton tai doc lap voi hieu ung cat bo cua LIMIT.

### Probe D — doc duong di cua du lieu tu API-den-UI (loai tru H4)

JSON tho cua `/api/dashboard` da giam dan truoc khi toi UI nen loi nam o phia server, khong phai o lop hien thi.
`src/components/dashboard/DashboardClient.tsx:517` map thang `upcomingTasks` khong sap xep lai, va tieu de o dong 500-501 la "Sắp đến hạn & Quá hạn" cung voi link "Xem tất cả" o dong 504 tro toi `/tasks?sort=due_date&order=asc` cho thay y dinh thiet ke la tang dan theo han gan nhat.
`src/lib/db.ts:392` (trong `hydrateTasks`) giu nguyen thu tu cua `rawTasks` bang `rawTasks.map(...)` nen khong dao thu tu.
Vay H4 bi loai tru bang chung JSON tho khop DB DESC va code map giu nguyen thu tu.

### Kiem tra sibling

Tim kiem `ORDER BY due_date` / `due_date DESC|ASC` trong `src/` chi co hai noi: dashboard (`DESC` co dinh, dong 99) va tasks API (doi so `orderDir`, dong 108).
Khong co noi nao khac cung lap lai loi DESC-co-dinh nay cho danh sach sap den han.

## 5. Root cause

**Nguyen nhan goc:** truy van upcoming o `src/app/api/dashboard/route.ts:95-102` dung `ORDER BY due_date DESC, id ASC` (dong 99) truoc `LIMIT 6` (dong 100) nen SQLite chon 6 task chua done co due_date xa nhat va tra theo thu tu giam dan, day cac viec qua han/hom nay/sap toi han ra ngoai danh sach khi co hon 6 task du dieu kien.

Bang chung chot: red loop runtime hai lan (cach >16 giay) deu RED voi cung ids [8,4,12,14,11,3] trung khop truy van DESC truc tiep tren DB; endpoint doi tac ASC va truy van ASC deu cho dung 6 viec som nhat [5,10,2,7,3,11]; probe mot-bien giam xuong 6 task dua id=5/id=10 tro lai danh sach nhung van giam dan.

## 6. Dung truoc phase fix (theo nhiem vu report-only)

Chua sua ma nao va chua them regression test vi nhiem vu yeu cau dung truoc phase fix.
Huong sua toi thieu du kien (chua ap dung): doi `ORDER BY due_date DESC` thanh `ORDER BY due_date ASC` tai `src/app/api/dashboard/route.ts:99`, sau do chay lai red loop tren (ky vong chuyen GREEN voi ids [5,10,2,7,3,11]) va bo sung regression test quanh API dashboard voi hon 6 task du dieu kien.
Rui ro con lai can luu y: cache 15 giay o `src/app/api/dashboard/route.ts:30-36` se lam moi thay doi du lieu chi phan anh sau toi da 15 giay, nen khi verify sau fix can cho het cua so nay hoac khoi dong lai server.
Khong co seam nong nao khac: loi nam ngay trong cau SQL cua route nen regression test o muc API la du de khoa hanh vi.
Server rieng tren port 3526 da bi kill theo port sau khi thu thap bang chung, va khong co thay doi nao duoc thuc hien tren `src/**`.
