/**
 * ISO/IEC 27001:2022 — แคตตาล็อกข้อกำหนดและมาตรการ
 *
 * แหล่งอ้างอิง: SoA จริงของธุรกิจ (docs/isms/statement-of-applicability.md)
 * ใช้ร่วมกันระหว่างโมดูล ISMS, หน้า landing (แบบประเมินฟรี) และ prompt ของ AI Advisor
 */
import type { AnnexCategory, AnnexControl, ISMSClause, OrgProfile } from '../types';

/** ข้อกำหนด ISMS ข้อ 4–10 (ส่วนที่ตรวจรับรอง — ไม่ใช่ Annex A) */
export const ISMS_CLAUSES: ISMSClause[] = [
  { id: '4.1', title: 'การเข้าใจองค์กรและบริบท' },
  { id: '4.2', title: 'ความต้องการและความคาดหวังของผู้มีส่วนได้เสีย' },
  { id: '4.3', title: 'การกำหนดขอบเขต ISMS' },
  { id: '4.4', title: 'ระบบบริหารความมั่นคงปลอดภัยสารสนเทศ' },
  { id: '5.1', title: 'ภาวะผู้นำและความมุ่งมั่น' },
  { id: '5.2', title: 'นโยบายความมั่นคงปลอดภัยสารสนเทศ' },
  { id: '5.3', title: 'บทบาท ความรับผิดชอบ และอำนาจหน้าที่' },
  { id: '6.1', title: 'การจัดการความเสี่ยงและโอกาส (รวม risk assessment/treatment)' },
  { id: '6.2', title: 'วัตถุประสงค์ความมั่นคงและแผนบรรลุผล' },
  { id: '6.3', title: 'การวางแผนการเปลี่ยนแปลง' },
  { id: '7.1', title: 'ทรัพยากร' },
  { id: '7.2', title: 'ความสามารถ (competence)' },
  { id: '7.3', title: 'ความตระหนัก (awareness)' },
  { id: '7.4', title: 'การสื่อสาร' },
  { id: '7.5', title: 'เอกสารสารสนเทศ (documented information)' },
  { id: '8.1', title: 'การวางแผนและควบคุมการดำเนินการ' },
  { id: '8.2', title: 'การประเมินความเสี่ยงตามรอบ' },
  { id: '8.3', title: 'การจัดการความเสี่ยงตามแผน' },
  { id: '9.1', title: 'การเฝ้าติดตาม วัดผล วิเคราะห์ และประเมิน' },
  { id: '9.2', title: 'การตรวจประเมินภายใน (internal audit)' },
  { id: '9.3', title: 'การทบทวนฝ่ายบริหาร (management review)' },
  { id: '10.1', title: 'การปรับปรุงอย่างต่อเนื่อง' },
  { id: '10.2', title: 'ข้อบกพร่องและปฏิบัติการแก้ไข (NC & CAPA)' },
];

export const CLAUSE_GROUPS: { section: string; title: string; ids: string[] }[] = [
  { section: '4', title: 'บริบทขององค์กร', ids: ['4.1', '4.2', '4.3', '4.4'] },
  { section: '5', title: 'ภาวะผู้นำ', ids: ['5.1', '5.2', '5.3'] },
  { section: '6', title: 'การวางแผน', ids: ['6.1', '6.2', '6.3'] },
  { section: '7', title: 'การสนับสนุน', ids: ['7.1', '7.2', '7.3', '7.4', '7.5'] },
  { section: '8', title: 'การดำเนินการ', ids: ['8.1', '8.2', '8.3'] },
  { section: '9', title: 'การประเมินสมรรถนะ', ids: ['9.1', '9.2', '9.3'] },
  { section: '10', title: 'การปรับปรุง', ids: ['10.1', '10.2'] },
];

export const CATEGORY_LABEL: Record<AnnexCategory, string> = {
  5: 'องค์กร (Organizational)',
  6: 'บุคลากร (People)',
  7: 'กายภาพ (Physical)',
  8: 'เทคโนโลยี (Technological)',
};

/** มาตรการ Annex A ทั้ง 93 ข้อ — ชื่อทางการ (EN) + ชื่อไทย */
export const ANNEX_A_CONTROLS: AnnexControl[] = [
  // ── หมวด 5 — Organizational (37) ──
  { id: '5.1', category: 5, title: 'Policies for information security', titleTh: 'นโยบายความมั่นคงปลอดภัยสารสนเทศ' },
  { id: '5.2', category: 5, title: 'Information security roles and responsibilities', titleTh: 'บทบาทและความรับผิดชอบด้านความมั่นคง' },
  { id: '5.3', category: 5, title: 'Segregation of duties', titleTh: 'การแบ่งแยกหน้าที่' },
  { id: '5.4', category: 5, title: 'Management responsibilities', titleTh: 'ความรับผิดชอบของผู้บริหาร' },
  { id: '5.5', category: 5, title: 'Contact with authorities', titleTh: 'การติดต่อกับหน่วยงานกำกับ' },
  { id: '5.6', category: 5, title: 'Contact with special interest groups', titleTh: 'การติดต่อกับกลุ่มผู้เชี่ยวชาญ' },
  { id: '5.7', category: 5, title: 'Threat intelligence', titleTh: 'ข่าวกรองภัยคุกคาม', isNew: true },
  { id: '5.8', category: 5, title: 'Information security in project management', titleTh: 'ความมั่นคงในการบริหารโครงการ' },
  { id: '5.9', category: 5, title: 'Inventory of information and other associated assets', titleTh: 'ทะเบียนทรัพย์สินสารสนเทศ' },
  { id: '5.10', category: 5, title: 'Acceptable use of information and other associated assets', titleTh: 'การใช้ทรัพย์สินอย่างเหมาะสม' },
  { id: '5.11', category: 5, title: 'Return of assets', titleTh: 'การคืนทรัพย์สิน' },
  { id: '5.12', category: 5, title: 'Classification of information', titleTh: 'การจัดชั้นความลับของข้อมูล' },
  { id: '5.13', category: 5, title: 'Labelling of information', titleTh: 'การติดฉลากข้อมูล' },
  { id: '5.14', category: 5, title: 'Information transfer', titleTh: 'การส่งผ่านข้อมูล' },
  { id: '5.15', category: 5, title: 'Access control', titleTh: 'การควบคุมการเข้าถึง' },
  { id: '5.16', category: 5, title: 'Identity management', titleTh: 'การจัดการอัตลักษณ์' },
  { id: '5.17', category: 5, title: 'Authentication information', titleTh: 'ข้อมูลยืนยันตัวตน' },
  { id: '5.18', category: 5, title: 'Access rights', titleTh: 'สิทธิ์การเข้าถึง' },
  { id: '5.19', category: 5, title: 'Information security in supplier relationships', titleTh: 'ความมั่นคงในความสัมพันธ์กับผู้ส่งมอบ' },
  { id: '5.20', category: 5, title: 'Addressing information security within supplier agreements', titleTh: 'ความมั่นคงในสัญญาผู้ส่งมอบ' },
  { id: '5.21', category: 5, title: 'Managing information security in the ICT supply chain', titleTh: 'ความมั่นคงในห่วงโซ่อุปทาน ICT', isNew: true },
  { id: '5.22', category: 5, title: 'Monitoring, review and change management of supplier services', titleTh: 'การเฝ้าติดตามและทบทวนบริการผู้ส่งมอบ' },
  { id: '5.23', category: 5, title: 'Information security for use of cloud services', titleTh: 'ความมั่นคงในการใช้บริการคลาวด์', isNew: true },
  { id: '5.24', category: 5, title: 'Information security incident management planning and preparation', titleTh: 'การวางแผนและเตรียมรับมือเหตุการณ์' },
  { id: '5.25', category: 5, title: 'Assessment and decision on information security events', titleTh: 'การประเมินและตัดสินใจต่อเหตุการณ์' },
  { id: '5.26', category: 5, title: 'Response to information security incidents', titleTh: 'การตอบสนองต่อเหตุการณ์ความมั่นคง' },
  { id: '5.27', category: 5, title: 'Learning from information security incidents', titleTh: 'การเรียนรู้จากเหตุการณ์' },
  { id: '5.28', category: 5, title: 'Collection of evidence', titleTh: 'การเก็บรวบรวมหลักฐาน' },
  { id: '5.29', category: 5, title: 'Information security during disruption', titleTh: 'ความมั่นคงระหว่างการหยุดชะงัก' },
  { id: '5.30', category: 5, title: 'ICT readiness for business continuity', titleTh: 'ความพร้อม ICT เพื่อความต่อเนื่องธุรกิจ', isNew: true },
  { id: '5.31', category: 5, title: 'Legal, statutory, regulatory and contractual requirements', titleTh: 'ข้อกำหนดกฎหมาย ระเบียบ และสัญญา' },
  { id: '5.32', category: 5, title: 'Intellectual property rights', titleTh: 'สิทธิ์ในทรัพย์สินทางปัญญา' },
  { id: '5.33', category: 5, title: 'Protection of records', titleTh: 'การคุ้มครองบันทึก' },
  { id: '5.34', category: 5, title: 'Privacy and protection of PII', titleTh: 'ความเป็นส่วนตัวและการคุ้มครองข้อมูลส่วนบุคคล' },
  { id: '5.35', category: 5, title: 'Independent review of information security', titleTh: 'การทบทวนความมั่นคงโดยอิสระ' },
  { id: '5.36', category: 5, title: 'Compliance with policies, rules and standards for information security', titleTh: 'การปฏิบัติตามนโยบายและมาตรฐาน' },
  { id: '5.37', category: 5, title: 'Documented operating procedures', titleTh: 'ขั้นตอนปฏิบัติงานที่เป็นเอกสาร' },

  // ── หมวด 6 — People (8) ──
  { id: '6.1', category: 6, title: 'Screening', titleTh: 'การคัดกรองก่อนจ้าง' },
  { id: '6.2', category: 6, title: 'Terms and conditions of employment', titleTh: 'เงื่อนไขการจ้างงาน' },
  { id: '6.3', category: 6, title: 'Information security awareness, education and training', titleTh: 'การสร้างความตระหนักและการอบรม' },
  { id: '6.4', category: 6, title: 'Disciplinary process', titleTh: 'กระบวนการทางวินัย' },
  { id: '6.5', category: 6, title: 'Responsibilities after termination or change of employment', titleTh: 'ความรับผิดชอบหลังพ้นสภาพ/เปลี่ยนงาน' },
  { id: '6.6', category: 6, title: 'Confidentiality or non-disclosure agreements', titleTh: 'ข้อตกลงรักษาความลับ (NDA)' },
  { id: '6.7', category: 6, title: 'Remote working', titleTh: 'การทำงานระยะไกล' },
  { id: '6.8', category: 6, title: 'Information security event reporting', titleTh: 'การรายงานเหตุการณ์ความมั่นคง' },

  // ── หมวด 7 — Physical (14) ──
  { id: '7.1', category: 7, title: 'Physical security perimeters', titleTh: 'เขตความมั่นคงทางกายภาพ' },
  { id: '7.2', category: 7, title: 'Physical entry', titleTh: 'การควบคุมการเข้าออก' },
  { id: '7.3', category: 7, title: 'Securing offices, rooms and facilities', titleTh: 'การรักษาความมั่นคงของสำนักงานและพื้นที่' },
  { id: '7.4', category: 7, title: 'Physical security monitoring', titleTh: 'การเฝ้าระวังทางกายภาพ', isNew: true },
  { id: '7.5', category: 7, title: 'Protecting against physical and environmental threats', titleTh: 'การป้องกันภัยคุกคามทางกายภาพและสิ่งแวดล้อม' },
  { id: '7.6', category: 7, title: 'Working in secure areas', titleTh: 'การทำงานในพื้นที่หวงห้าม' },
  { id: '7.7', category: 7, title: 'Clear desk and clear screen', titleTh: 'โต๊ะสะอาดและหน้าจอสะอาด' },
  { id: '7.8', category: 7, title: 'Equipment siting and protection', titleTh: 'การจัดวางและป้องกันอุปกรณ์' },
  { id: '7.9', category: 7, title: 'Security of assets off-premises', titleTh: 'ความมั่นคงของทรัพย์สินนอกสถานที่' },
  { id: '7.10', category: 7, title: 'Storage media', titleTh: 'สื่อบันทึกข้อมูล' },
  { id: '7.11', category: 7, title: 'Supporting utilities', titleTh: 'ระบบสาธารณูปโภคสนับสนุน' },
  { id: '7.12', category: 7, title: 'Cabling security', titleTh: 'ความมั่นคงของการเดินสาย' },
  { id: '7.13', category: 7, title: 'Equipment maintenance', titleTh: 'การบำรุงรักษาอุปกรณ์' },
  { id: '7.14', category: 7, title: 'Secure disposal or re-use of equipment', titleTh: 'การกำจัดหรือนำอุปกรณ์กลับมาใช้อย่างปลอดภัย' },

  // ── หมวด 8 — Technological (34) ──
  { id: '8.1', category: 8, title: 'User endpoint devices', titleTh: 'อุปกรณ์ปลายทางของผู้ใช้' },
  { id: '8.2', category: 8, title: 'Privileged access rights', titleTh: 'สิทธิ์การเข้าถึงระดับสูง' },
  { id: '8.3', category: 8, title: 'Information access restriction', titleTh: 'การจำกัดการเข้าถึงข้อมูล' },
  { id: '8.4', category: 8, title: 'Access to source code', titleTh: 'การเข้าถึงซอร์สโค้ด' },
  { id: '8.5', category: 8, title: 'Secure authentication', titleTh: 'การยืนยันตัวตนที่มั่นคง' },
  { id: '8.6', category: 8, title: 'Capacity management', titleTh: 'การบริหารขีดความสามารถ' },
  { id: '8.7', category: 8, title: 'Protection against malware', titleTh: 'การป้องกันมัลแวร์' },
  { id: '8.8', category: 8, title: 'Management of technical vulnerabilities', titleTh: 'การจัดการช่องโหว่ทางเทคนิค' },
  { id: '8.9', category: 8, title: 'Configuration management', titleTh: 'การจัดการการตั้งค่า (configuration)', isNew: true },
  { id: '8.10', category: 8, title: 'Information deletion', titleTh: 'การลบข้อมูล', isNew: true },
  { id: '8.11', category: 8, title: 'Data masking', titleTh: 'การปกปิดข้อมูล (masking)', isNew: true },
  { id: '8.12', category: 8, title: 'Data leakage prevention', titleTh: 'การป้องกันข้อมูลรั่วไหล (DLP)', isNew: true },
  { id: '8.13', category: 8, title: 'Information backup', titleTh: 'การสำรองข้อมูล' },
  { id: '8.14', category: 8, title: 'Redundancy of information processing facilities', titleTh: 'ความซ้ำซ้อนของระบบประมวลผล' },
  { id: '8.15', category: 8, title: 'Logging', titleTh: 'การบันทึกล็อก' },
  { id: '8.16', category: 8, title: 'Monitoring activities', titleTh: 'การเฝ้าติดตามกิจกรรม', isNew: true },
  { id: '8.17', category: 8, title: 'Clock synchronization', titleTh: 'การซิงโครไนซ์นาฬิกา' },
  { id: '8.18', category: 8, title: 'Use of privileged utility programs', titleTh: 'การใช้โปรแกรมอรรถประโยชน์สิทธิ์สูง' },
  { id: '8.19', category: 8, title: 'Installation of software on operational systems', titleTh: 'การติดตั้งซอฟต์แวร์บนระบบที่ใช้งานจริง' },
  { id: '8.20', category: 8, title: 'Networks security', titleTh: 'ความมั่นคงของเครือข่าย' },
  { id: '8.21', category: 8, title: 'Security of network services', titleTh: 'ความมั่นคงของบริการเครือข่าย' },
  { id: '8.22', category: 8, title: 'Segregation of networks', titleTh: 'การแบ่งแยกเครือข่าย' },
  { id: '8.23', category: 8, title: 'Web filtering', titleTh: 'การกรองเว็บ', isNew: true },
  { id: '8.24', category: 8, title: 'Use of cryptography', titleTh: 'การใช้การเข้ารหัสและการจัดการกุญแจ' },
  { id: '8.25', category: 8, title: 'Secure development life cycle', titleTh: 'วงจรการพัฒนาที่มั่นคง' },
  { id: '8.26', category: 8, title: 'Application security requirements', titleTh: 'ข้อกำหนดความมั่นคงของแอปพลิเคชัน' },
  { id: '8.27', category: 8, title: 'Secure system architecture and engineering principles', titleTh: 'หลักการออกแบบสถาปัตยกรรมที่มั่นคง' },
  { id: '8.28', category: 8, title: 'Secure coding', titleTh: 'การเขียนโค้ดที่มั่นคง', isNew: true },
  { id: '8.29', category: 8, title: 'Security testing in development and acceptance', titleTh: 'การทดสอบความมั่นคงระหว่างพัฒนาและตรวจรับ' },
  { id: '8.30', category: 8, title: 'Outsourced development', titleTh: 'การพัฒนาโดยผู้รับจ้างภายนอก' },
  { id: '8.31', category: 8, title: 'Separation of development, test and production environments', titleTh: 'การแยกสภาพแวดล้อม dev / test / production' },
  { id: '8.32', category: 8, title: 'Change management', titleTh: 'การจัดการการเปลี่ยนแปลง' },
  { id: '8.33', category: 8, title: 'Test information', titleTh: 'ข้อมูลที่ใช้ทดสอบ' },
  { id: '8.34', category: 8, title: 'Protection of information systems during audit testing', titleTh: 'การป้องกันระบบระหว่างการตรวจประเมิน' },
];

/** โปรไฟล์เริ่มต้น — ตอบ "ใช่" ไว้ก่อนทุกข้อ = ไม่ตัด control ใดเลย (ปลอดภัยที่สุด) */
export const DEFAULT_ORG_PROFILE: OrgProfile = {
  hasServerRoom: true,
  hasOnPremNetwork: true,
  managesOwnOS: true,
  outsourcesDev: true,
  usesRealDataInTest: true,
  hasEmployees: true,
  processesPII: true,
  usesCloudSuppliers: true,
  developsSoftware: true,
  needsCertification: true,
};

export interface ProfileQuestion {
  key: keyof OrgProfile;
  question: string;
  /** ถ้าตอบ "ไม่" → ตัด control เหล่านี้ออก (applicable = false) */
  excludesWhenFalse: string[];
  /** เหตุผลการไม่นำไปใช้ (ข้อกำหนด 6.1.3 d — justification for exclusion) */
  exclusionReason: string;
}

/**
 * 10 คำถามที่ derive ความเกี่ยวข้องของทั้ง 93 controls
 * mapping มาจาก SoA จริงของธุรกิจ (10 controls ที่ประเมินแล้วว่า "ไม่นำไปใช้")
 */
export const PROFILE_QUESTIONS: ProfileQuestion[] = [
  {
    key: 'hasServerRoom',
    question: 'ธุรกิจมี server room หรือพื้นที่หวงห้ามทางกายภาพของตนเองหรือไม่?',
    excludesWhenFalse: ['7.6', '7.11', '7.12'],
    exclusionReason: 'ไม่มี server room / พื้นที่หวงห้ามของตนเอง — โครงสร้างพื้นฐานอยู่บนคลาวด์ที่มีการควบคุมทางกายภาพของผู้ให้บริการ (อ้าง 5.23)',
  },
  {
    key: 'hasOnPremNetwork',
    question: 'ธุรกิจมีเครือข่ายองค์กรของตนเอง (on-premises network) หรือไม่?',
    excludesWhenFalse: ['8.20', '8.22', '8.23'],
    exclusionReason: 'ไม่มีเครือข่ายองค์กรที่ดูแลเอง — ใช้ edge/cloud network ของผู้ให้บริการ การแบ่งแยกทำที่ระดับ tenant/RLS แทน (ดู 8.3)',
  },
  {
    key: 'managesOwnOS',
    question: 'ธุรกิจดูแลระบบปฏิบัติการ/เซิร์ฟเวอร์เอง (ไม่ใช่ serverless หรือ managed ทั้งหมด) หรือไม่?',
    excludesWhenFalse: ['8.7', '8.18'],
    exclusionReason: 'สถาปัตยกรรม serverless/managed ทั้งหมด — ไม่มี OS-level surface ที่ธุรกิจดูแลเอง (อุปกรณ์ปลายทางประเมินแยกใน 8.1)',
  },
  {
    key: 'outsourcesDev',
    question: 'ธุรกิจจ้างพัฒนาซอฟต์แวร์จากภายนอกหรือไม่?',
    excludesWhenFalse: ['8.30'],
    exclusionReason: 'ไม่มีการจ้างพัฒนาซอฟต์แวร์จากภายนอก — การพัฒนาทั้งหมดทำภายในธุรกิจ',
  },
  {
    key: 'usesRealDataInTest',
    question: 'ธุรกิจใช้ข้อมูลจริง (รวม PII) เป็นข้อมูลทดสอบหรือไม่?',
    excludesWhenFalse: ['8.33'],
    exclusionReason: 'ไม่ใช้ข้อมูลจริงเป็นข้อมูลทดสอบ — ข้อมูลทดสอบเป็น catalog/seed ที่สร้างขึ้นเอง ไม่มี PII',
  },
  {
    key: 'hasEmployees',
    question: 'ธุรกิจมีพนักงานหรือผู้รับเหมาหรือไม่?',
    excludesWhenFalse: ['6.1', '6.2', '6.3', '6.4', '6.5', '6.6', '6.7'],
    exclusionReason: 'ยังไม่มีพนักงาน/ผู้รับเหมา (ผู้ปฏิบัติงานคนเดียวคือเจ้าของ) — ต้องทบทวนทันทีเมื่อรับทีม',
  },
  {
    key: 'processesPII',
    question: 'ธุรกิจประมวลผลข้อมูลส่วนบุคคล (PDPA) หรือไม่?',
    excludesWhenFalse: ['5.34'],
    exclusionReason: 'ไม่มีการประมวลผลข้อมูลส่วนบุคคล',
  },
  {
    key: 'usesCloudSuppliers',
    question: 'ธุรกิจใช้บริการคลาวด์หรือผู้ให้บริการภายนอกหรือไม่?',
    excludesWhenFalse: ['5.23'],
    exclusionReason: 'ไม่มีการใช้บริการคลาวด์',
  },
  {
    key: 'developsSoftware',
    question: 'ธุรกิจพัฒนาซอฟต์แวร์เองหรือไม่?',
    excludesWhenFalse: ['8.4', '8.25', '8.26', '8.27', '8.28', '8.29', '8.31'],
    exclusionReason: 'ธุรกิจไม่ได้พัฒนาซอฟต์แวร์เอง — ใช้ซอฟต์แวร์สำเร็จรูป/SaaS เท่านั้น',
  },
  {
    key: 'needsCertification',
    question: 'ธุรกิจต้องยื่นขอรับรอง หรือมีลูกค้าองค์กรขอตรวจ security review หรือไม่?',
    excludesWhenFalse: [],
    exclusionReason: '',
  },
];

/**
 * derive ความเกี่ยวข้องของ 93 controls จาก org profile
 * คืน map: controlId → { applicable, reason } เฉพาะตัวที่ถูก "ตัดออก"
 */
export function deriveExclusions(profile: OrgProfile): Map<string, string> {
  const excluded = new Map<string, string>();
  for (const q of PROFILE_QUESTIONS) {
    if (profile[q.key] === false) {
      for (const id of q.excludesWhenFalse) excluded.set(id, q.exclusionReason);
    }
  }
  return excluded;
}

export const CONTROL_BY_ID = new Map(ANNEX_A_CONTROLS.map(c => [c.id, c]));
