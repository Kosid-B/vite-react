# ADR — บันทึกการตัดสินใจทางสถาปัตยกรรม

> **ADR ย่อจาก Architecture Decision Record** — บันทึก "ตัดสินใจอะไร เพราะอะไร แลกอะไรไป"
> ไม่ใช่คู่มือการใช้งาน และไม่ใช่สเปก

## ADR มีไว้แก้ปัญหาอะไรในโปรเจกต์นี้

🔴 ปัญหาจริงที่เกิดซ้ำ ๆ และ ADR แก้ตรงจุด:
**การตัดสินใจอยู่ในแชต แล้วแชตหายไปกับ context window** — รอบถัดไปเราอ่านแต่ผลลัพธ์ (โค้ด)
แล้วเดาเหตุผลใหม่เอง · บางครั้งเดากลับด้านจนรื้อของที่ตั้งใจทำ
(บทเรียนเดียวกับ [LESSONS-LEDGER](../LESSONS-LEDGER.md) #41: *ยอมรับว่าพูดผิดในแชต ≠ แก้แล้ว*)

**เส้นแบ่งกับเอกสารที่มีอยู่แล้ว — ห้ามเขียนซ้ำกัน**

| เอกสาร | ตอบคำถาม | อัปเดตเมื่อ |
|---|---|---|
| `CLAUDE.md` | **กฎที่ต้องทำตามวันนี้** | กฎเปลี่ยน |
| `docs/LESSONS-LEDGER.md` | **เคยพลาดอะไร → กลไกอะไรกันไว้** | พลาด |
| `docs/adr/*` | **ทำไมถึงเลือกทางนี้ และไม่เลือกทางอื่น** | ตัดสินใจครั้งใหม่ (ของเดิมไม่ลบ) |

⚠️ **ADR ไม่ถูกแก้ย้อนหลัง** — ตัดสินใจใหม่ที่ขัดของเก่า ให้เขียน ADR ใหม่แล้ว
ตั้งสถานะของเก่าเป็น `superseded-by` · ประวัติที่ถูกลบคือประวัติที่สอนอะไรไม่ได้

## สถานะที่ใช้ได้ (มีเทสต์บังคับ)

| สถานะ | ความหมาย |
|---|---|
| `accepted` | ตัดสินใจแล้ว และทำแล้ว |
| `proposed` | เสนอแล้ว ยังไม่ตัดสิน |
| `blocked` | ตัดสินใจแล้วว่าจะทำ แต่ **ติดด่านที่ระบุชื่อได้** |
| `rejected` | พิจารณาแล้วไม่ทำ (เหตุผลสำคัญกว่าตัวการตัดสินใจ) |
| `superseded` | ถูกแทนด้วย ADR ใหม่ |

## รายการ

| # | เรื่อง | สถานะ |
|---|---|---|
| [0001](0001-use-adr.md) | ใช้ ADR บันทึกการตัดสินใจ | `accepted` |
| [0002](0002-marketing-os-event-bridge.md) | ส่ง event ไป Marketing OS ผ่าน edge function เท่านั้น | `accepted` |
| [0003](0003-codec-layer.md) | แยกชั้นแปลง (codec) ออกจากชั้นส่ง | `accepted` |
| [0004](0004-packaging-envelope.md) | ซองข้อมูลเป็นรูปแบบ "ที่เก็บของเรา" ไม่ใช่รูปแบบสายส่ง | `accepted` |
| [0005](0005-no-erasure-coding.md) | **ไม่ใช้ erasure coding** — ใช้สำเนา + ส่งซ้ำ + นับของหาย | `rejected` |
| [0006](0006-data-cdn-feed.md) | CDN ข้อมูล (feed รวมที่แคชที่ขอบ) | `proposed` |
| [0007](0007-server-side-business-events.md) | event ฝั่งธุรกิจ 7 ตัวต้องยิงจากเซิร์ฟเวอร์ | `proposed` |
| [0008](0008-common-event-format.md) | CEF — รูปแบบ event กลางหนึ่งเดียว แล้วแปลงออกทีละปลายทาง | `accepted` |
| [0009](0009-marketing-os-behavior-ingest.md) | ป้อน Marketing OS ผ่าน `marketing-behavior-ingest` (ประตูจริงของเขา) | `accepted` |
| [0010](0010-freeze-baseline-is-measurable.md) | `Freeze Phase 1 baseline` เป็นเกณฑ์ที่ตรวจจากรีโปได้ | `accepted` |
| [0011](0011-single-supabase-project.md) | รวมฐานข้อมูลเป็น Supabase project เดียว (schema `marketing_os`) | `accepted` |
| [0012](0012-rpc-only-into-marketing-os.md) | เข้า `marketing_os` ผ่าน rpc ใน `public` เท่านั้น ห้ามพึ่ง Exposed schemas | `accepted` |
| [0013](0013-marketing-os-service-role-only.md) | เปิด `marketing_os` ให้ `service_role` เท่านั้น ยังไม่เปิดให้ browser role | `accepted` |
| [0014](0014-fill-marketing-os-tables-by-app-usage.md) | เติมตาราง `marketing_os` ตาม "ของที่แอปใช้" ไม่ใช่ "ของที่มีข้อมูล" | `accepted` |
| [0015](0015-identity-service-key-scoped.md) | identity ของแอป OS: ทาง (ก) service key แบบจำกัดขอบ | `superseded` |
| [0016](0016-identity-shared-auth-users.md) | identity: แมปบัญชีเดียวเข้า `auth.users` ของเรา + RLS อิงการเป็นสมาชิก | `accepted` |
| [0017](0017-migration-names-are-timestamps.md) | ชื่อไฟล์ migration เป็น timestamp UTC ไม่ใช่เลขลำดับ | `accepted` |
| [0018](0018-innovation-diagnoses-before-ideating.md) | ฟีเจอร์นวัตกรรม "วินิจฉัยก่อนคิด" ไม่ใช่เครื่องผลิตไอเดีย | `accepted` |
| [0019](0019-adopt-two-skills-not-the-pack.md) | เติมช่องว่างด้วย skill ของเราเอง 2 ตัว แทนติดตั้งชุด Superpowers ทั้งแพ็ก | `accepted` |
| [0020](0020-value-loop-is-runtime-not-second-chain.md) | ห่วงโซ่คุณค่า 9 ขั้นเป็น "วงจรตอนรัน" + ECO moat + ด่านวัวสีม่วง | `accepted` |
| [0021](0021-outcome-log-is-the-only-gate.md) | ผลลัพธ์/บทเรียนผูกกับการตัดสินใจ + ประตูเดียวที่ตัดสินว่าพูดได้แค่ไหน | `accepted` |

กลไกบังคับรูปแบบ: `src/lib/__tests__/adr.test.ts`
