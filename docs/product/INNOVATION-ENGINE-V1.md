# Innovation Engine v1 — แผนที่ว่ากรอบแต่ละอันมาจากเอกสารแผ่นไหน

> สร้าง 30 พ.ย. 2569 · เจ้าของสั่ง: *"ใช้ ENT501 เป็นข้อมูลในการสร้าง Feature Innovation + AI agent + SKILL.md"*
> ขอบเขตที่เจ้าของเลือก: **(ก) ทำให้ลูกค้า SME ในแอป** ⇒ ต้องผ่าน `moat-architecture` + GOLDEN QUESTION

## สิ่งที่ "เทรนด้วยข้อมูลนี้" หมายถึงจริง ๆ (ตรวจได้)

🔴 **เราไม่ได้ fine-tune โมเดล และไม่ได้ยัดไฟล์เข้า prompt** — ห้ามพูดว่า "เทรนโมเดลแล้ว"
ที่ทำจริง 3 ชั้น ซึ่งตรวจได้ทุกชั้น:

| ชั้น | ทำอะไร | ตรวจยังไง |
|---|---|---|
| ① กฎ → โค้ด | กรอบของวิชาถูกเขียนเป็นค่าคงที่ + ฟังก์ชัน pure | `innovationEngine.test.ts` |
| ② agent ถูกบังคับให้ใช้กฎ | `INNOVATION_AGENT.knowledgeBase` + `innovationInstruction()` derive จาก ① ที่เดียว | `innovationAgent.test.ts` |
| ③ AI ในหน้าจอได้บริบทจริง | `AiAssist` ส่ง **คอขวดที่วัดได้** + `innovationBlock()` เข้า prompt | typecheck บังคับให้ทุก `PageId` มี context |

⚠️ ชั้นที่ **ยังไม่มี**: ผลลัพธ์จริงจากธุรกิจผู้ใช้ไหลกลับมาปรับเกณฑ์
(ต้องมีผู้ใช้ 5 รายตาม `moatReadiness()`) ⇒ ทุกเกณฑ์จึงเป็น `policy`/`hypothesis`

## ตารางที่มา

| สิ่งที่อยู่ในโค้ด | มาจาก | หมายเหตุความถูกต้อง |
|---|---|---|
| `INNOVATION_COMPONENTS` (3 องค์ประกอบ) | W1 ทฤษฎี §องค์ประกอบที่เป็นมิติสำคัญ (Newness · Economic Benefits · Knowledge/Creativity) | 🟢 คัดจากเอกสารตรง |
| `INNOVATION_PS` (4P) + incremental/radical | W1 แผ่น 30 · ตาราง 1.2–1.3 | 🟢 เอกสารให้เครดิต Schumpeter |
| `INNOVATION_STAGES` (Searching→Selecting→Implementing[Acquiring·Executing·Launching·Sustaining]→Learning) | W1 แผ่น 18–21 | 🟢 คัดจากเอกสารตรง |
| `INNOVATION_SOURCES` (11 แหล่ง) | W2 แผ่น 5 (ช็อก/อุบัติเหตุ/คู่แข่ง/ร่วมมือ/กฎเกณฑ์/โฆษณา/แรงบันดาลใจ/Knowledge Push) + แผ่น 8–12 (Users as Innovators · Extreme Users · Watching Others · Recombinant) | 🟢 คัดจากเอกสารตรง |
| `PULL_SOURCES` + กฎ "radical ต้องมีฝั่งดึง" | W2 แผ่น 15 (ต้องใช้ทั้ง Push และ Pull) | 🟡 การตีความเป็นกฎกั้นเป็นของเรา |
| `ABSORPTIVE_DIMENSIONS` + `absorptionGap()` | W1 ทฤษฎี — Cohen & Levinthal (1990:128) · Zahra & George (2002:185): Potential = Acquisition+Assimilation · Realized = Transformation+Exploitation | 🟢 คัดจากเอกสารตรง (ยังไม่ได้เปิดต้นฉบับสองฉบับนั้นเอง) |
| `ADOPTER_GROUPS` · `CHASM_NOTE` | W1 ทฤษฎี หน้า 6 | 🔴 **เอกสารให้เครดิต "The chasm" กับ Rogers · วรรณกรรมสายกลยุทธ์ให้เครดิต Moore (1991)** — บันทึกไว้ทั้งสองทาง ยังไม่ได้ตรวจต้นฉบับ |
| `KOTTER_8` · `ADKAR` · `changeApproach()` | W7 (ENT501-W7-FTF) + เอกสาร WHAT IS THE ADKAR (Prosci) | 🟢 รายการขั้นคัดจากเอกสาร · กฎ "เลือกตัวไหนเมื่อไร" เป็นของเรา |
| `INNOVATION_IS_NOT` | ของเราเอง ประกอบจากองค์ประกอบ 3 ข้อ | 🟡 ข้อสรุปของเรา ไม่ใช่ประโยคในเอกสาร |
| ลำดับคอขวด 6 ข้อ (`innovationBottleneck`) | **ของเราเอง** ประกอบจาก W1 (กระบวนการ) + W1 ทฤษฎี (absorptive) + W7 (change) | 🟡 นี่คือส่วนที่เป็น POD ของเรา ไม่ใช่เนื้อหาวิชา |

## สิ่งที่อ่านแล้วแต่ **ยังไม่ได้เอาเข้าโค้ดรอบนี้**

เก็บไว้เป็นงานถัดไป — เขียนไว้เพื่อไม่ให้หลงคิดว่าทั้งวิชาถูกใช้แล้ว:

- **W3 Dynamic Capabilities** (sensing/seizing/transforming) — ซ้อนกับ `businessGenome`/VRIO ที่มีอยู่ ต้องออกแบบไม่ให้เป็นแหล่งความจริงที่สาม
- **W4 Business Model Canvas 9 ช่อง + Value Proposition** — ซ้อนกับหน้า `bmc` (MIT 24 ขั้น) ที่มีอยู่แล้ว
- **W5 Blue Ocean / Value Innovation** — ซ้อนกับ `positioningEngine` + `competitiveStrategy`
- **W6** — ยังไม่ได้แยกว่าส่วนไหนไม่ซ้ำกับของเดิม
- **W8 Blackler (Embedded/Encultured/Embodied/Embrained) + วงจร KM + IP (สิทธิบัตร/ลิขสิทธิ์/Design Rights/Licensing)** — ของมีค่า แต่ต้องมีที่เก็บข้อมูลก่อน
- **Porter (1985) Five Forces + Generic Strategies** — 🔴 ปิดช่องว่างที่ W3 ทิ้งไว้ (W3 บอกว่า Dynamic Capabilities นำไปสู่ "ความได้เปรียบ" แต่ไม่นิยามมัน) ⇒ ต้องเข้า `competitiveStrategy` ไม่ใช่ไฟล์นวัตกรรม · และเป็นกรอบปี 1985 ⇒ `policy` เสมอ
- **MAVELL (งานกลุ่ม W4–W5)** — เคสจริงที่ใช้ทดสอบเอนจินได้ แต่เป็นงานเรียนของเจ้าของ ไม่ใช่ข้อมูลลูกค้า ⇒ ไม่เอาเข้าแอป

## 5 ไฟล์ที่อ่านไม่ได้ (สแกนเป็นรูป)

`Week3-Ford` · `Week3-CEMEX` · `Week3-Google-market_innovation` · เอกสารไทย W2 ×2
⇒ `pdftotext` คืน 5–12 ตัวอักษร ⇒ **ยังไม่ได้อ่าน** — ห้ามอ้างเนื้อหาในนั้น
