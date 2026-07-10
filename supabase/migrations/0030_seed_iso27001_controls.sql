-- 0030_seed_iso27001_controls.sql
-- ---------------------------------------------------------------------------
-- ⚠️ ไฟล์นี้ถูก GENERATE — อย่าแก้ด้วยมือ
--    แหล่งความจริง: src/lib/iso27001-catalog.ts
--    สร้างใหม่ด้วย: node scripts/gen-isms-controls-seed.mjs > supabase/migrations/0030_seed_iso27001_controls.sql
--
-- เก็บเฉพาะ รหัส + ชื่อหัวข้อทางการ + ชื่อไทย + หมวด (93 controls)
-- ไม่มีตัวบท/implementation guidance ของ ISO — ดู source_ref แล้วเปิดเล่มจริง
-- guidance_th เว้นว่างไว้ ให้เราเขียนเองภายหลัง
-- ---------------------------------------------------------------------------

insert into public.isms_standards (code, version, title)
values ('ISO/IEC 27001', '2022', 'Information security management systems — Requirements')
on conflict (code, version) do nothing;

insert into public.isms_controls (standard_id, code, title_en, title_th, category, is_new_2022, source_ref)
select s.id, v.code, v.title_en, v.title_th, v.category, v.is_new,
       'ISO/IEC 27002:2022 §' || v.code
from public.isms_standards s
cross join (values
    ('5.1', 'Policies for information security', 'นโยบายความมั่นคงปลอดภัยสารสนเทศ', 5::smallint, false),
    ('5.2', 'Information security roles and responsibilities', 'บทบาทและความรับผิดชอบด้านความมั่นคง', 5::smallint, false),
    ('5.3', 'Segregation of duties', 'การแบ่งแยกหน้าที่', 5::smallint, false),
    ('5.4', 'Management responsibilities', 'ความรับผิดชอบของผู้บริหาร', 5::smallint, false),
    ('5.5', 'Contact with authorities', 'การติดต่อกับหน่วยงานกำกับ', 5::smallint, false),
    ('5.6', 'Contact with special interest groups', 'การติดต่อกับกลุ่มผู้เชี่ยวชาญ', 5::smallint, false),
    ('5.7', 'Threat intelligence', 'ข่าวกรองภัยคุกคาม', 5::smallint, true),
    ('5.8', 'Information security in project management', 'ความมั่นคงในการบริหารโครงการ', 5::smallint, false),
    ('5.9', 'Inventory of information and other associated assets', 'ทะเบียนทรัพย์สินสารสนเทศ', 5::smallint, false),
    ('5.10', 'Acceptable use of information and other associated assets', 'การใช้ทรัพย์สินอย่างเหมาะสม', 5::smallint, false),
    ('5.11', 'Return of assets', 'การคืนทรัพย์สิน', 5::smallint, false),
    ('5.12', 'Classification of information', 'การจัดชั้นความลับของข้อมูล', 5::smallint, false),
    ('5.13', 'Labelling of information', 'การติดฉลากข้อมูล', 5::smallint, false),
    ('5.14', 'Information transfer', 'การส่งผ่านข้อมูล', 5::smallint, false),
    ('5.15', 'Access control', 'การควบคุมการเข้าถึง', 5::smallint, false),
    ('5.16', 'Identity management', 'การจัดการอัตลักษณ์', 5::smallint, false),
    ('5.17', 'Authentication information', 'ข้อมูลยืนยันตัวตน', 5::smallint, false),
    ('5.18', 'Access rights', 'สิทธิ์การเข้าถึง', 5::smallint, false),
    ('5.19', 'Information security in supplier relationships', 'ความมั่นคงในความสัมพันธ์กับผู้ส่งมอบ', 5::smallint, false),
    ('5.20', 'Addressing information security within supplier agreements', 'ความมั่นคงในสัญญาผู้ส่งมอบ', 5::smallint, false),
    ('5.21', 'Managing information security in the ICT supply chain', 'ความมั่นคงในห่วงโซ่อุปทาน ICT', 5::smallint, false),
    ('5.22', 'Monitoring, review and change management of supplier services', 'การเฝ้าติดตามและทบทวนบริการผู้ส่งมอบ', 5::smallint, false),
    ('5.23', 'Information security for use of cloud services', 'ความมั่นคงในการใช้บริการคลาวด์', 5::smallint, true),
    ('5.24', 'Information security incident management planning and preparation', 'การวางแผนและเตรียมรับมือเหตุการณ์', 5::smallint, false),
    ('5.25', 'Assessment and decision on information security events', 'การประเมินและตัดสินใจต่อเหตุการณ์', 5::smallint, false),
    ('5.26', 'Response to information security incidents', 'การตอบสนองต่อเหตุการณ์ความมั่นคง', 5::smallint, false),
    ('5.27', 'Learning from information security incidents', 'การเรียนรู้จากเหตุการณ์', 5::smallint, false),
    ('5.28', 'Collection of evidence', 'การเก็บรวบรวมหลักฐาน', 5::smallint, false),
    ('5.29', 'Information security during disruption', 'ความมั่นคงระหว่างการหยุดชะงัก', 5::smallint, false),
    ('5.30', 'ICT readiness for business continuity', 'ความพร้อม ICT เพื่อความต่อเนื่องธุรกิจ', 5::smallint, true),
    ('5.31', 'Legal, statutory, regulatory and contractual requirements', 'ข้อกำหนดกฎหมาย ระเบียบ และสัญญา', 5::smallint, false),
    ('5.32', 'Intellectual property rights', 'สิทธิ์ในทรัพย์สินทางปัญญา', 5::smallint, false),
    ('5.33', 'Protection of records', 'การคุ้มครองบันทึก', 5::smallint, false),
    ('5.34', 'Privacy and protection of PII', 'ความเป็นส่วนตัวและการคุ้มครองข้อมูลส่วนบุคคล', 5::smallint, false),
    ('5.35', 'Independent review of information security', 'การทบทวนความมั่นคงโดยอิสระ', 5::smallint, false),
    ('5.36', 'Compliance with policies, rules and standards for information security', 'การปฏิบัติตามนโยบายและมาตรฐาน', 5::smallint, false),
    ('5.37', 'Documented operating procedures', 'ขั้นตอนปฏิบัติงานที่เป็นเอกสาร', 5::smallint, false),
    ('6.1', 'Screening', 'การคัดกรองก่อนจ้าง', 6::smallint, false),
    ('6.2', 'Terms and conditions of employment', 'เงื่อนไขการจ้างงาน', 6::smallint, false),
    ('6.3', 'Information security awareness, education and training', 'การสร้างความตระหนักและการอบรม', 6::smallint, false),
    ('6.4', 'Disciplinary process', 'กระบวนการทางวินัย', 6::smallint, false),
    ('6.5', 'Responsibilities after termination or change of employment', 'ความรับผิดชอบหลังพ้นสภาพ/เปลี่ยนงาน', 6::smallint, false),
    ('6.6', 'Confidentiality or non-disclosure agreements', 'ข้อตกลงรักษาความลับ (NDA)', 6::smallint, false),
    ('6.7', 'Remote working', 'การทำงานระยะไกล', 6::smallint, false),
    ('6.8', 'Information security event reporting', 'การรายงานเหตุการณ์ความมั่นคง', 6::smallint, false),
    ('7.1', 'Physical security perimeters', 'เขตความมั่นคงทางกายภาพ', 7::smallint, false),
    ('7.2', 'Physical entry', 'การควบคุมการเข้าออก', 7::smallint, false),
    ('7.3', 'Securing offices, rooms and facilities', 'การรักษาความมั่นคงของสำนักงานและพื้นที่', 7::smallint, false),
    ('7.4', 'Physical security monitoring', 'การเฝ้าระวังทางกายภาพ', 7::smallint, true),
    ('7.5', 'Protecting against physical and environmental threats', 'การป้องกันภัยคุกคามทางกายภาพและสิ่งแวดล้อม', 7::smallint, false),
    ('7.6', 'Working in secure areas', 'การทำงานในพื้นที่หวงห้าม', 7::smallint, false),
    ('7.7', 'Clear desk and clear screen', 'โต๊ะสะอาดและหน้าจอสะอาด', 7::smallint, false),
    ('7.8', 'Equipment siting and protection', 'การจัดวางและป้องกันอุปกรณ์', 7::smallint, false),
    ('7.9', 'Security of assets off-premises', 'ความมั่นคงของทรัพย์สินนอกสถานที่', 7::smallint, false),
    ('7.10', 'Storage media', 'สื่อบันทึกข้อมูล', 7::smallint, false),
    ('7.11', 'Supporting utilities', 'ระบบสาธารณูปโภคสนับสนุน', 7::smallint, false),
    ('7.12', 'Cabling security', 'ความมั่นคงของการเดินสาย', 7::smallint, false),
    ('7.13', 'Equipment maintenance', 'การบำรุงรักษาอุปกรณ์', 7::smallint, false),
    ('7.14', 'Secure disposal or re-use of equipment', 'การกำจัดหรือนำอุปกรณ์กลับมาใช้อย่างปลอดภัย', 7::smallint, false),
    ('8.1', 'User endpoint devices', 'อุปกรณ์ปลายทางของผู้ใช้', 8::smallint, false),
    ('8.2', 'Privileged access rights', 'สิทธิ์การเข้าถึงระดับสูง', 8::smallint, false),
    ('8.3', 'Information access restriction', 'การจำกัดการเข้าถึงข้อมูล', 8::smallint, false),
    ('8.4', 'Access to source code', 'การเข้าถึงซอร์สโค้ด', 8::smallint, false),
    ('8.5', 'Secure authentication', 'การยืนยันตัวตนที่มั่นคง', 8::smallint, false),
    ('8.6', 'Capacity management', 'การบริหารขีดความสามารถ', 8::smallint, false),
    ('8.7', 'Protection against malware', 'การป้องกันมัลแวร์', 8::smallint, false),
    ('8.8', 'Management of technical vulnerabilities', 'การจัดการช่องโหว่ทางเทคนิค', 8::smallint, false),
    ('8.9', 'Configuration management', 'การจัดการการตั้งค่า (configuration)', 8::smallint, true),
    ('8.10', 'Information deletion', 'การลบข้อมูล', 8::smallint, true),
    ('8.11', 'Data masking', 'การปกปิดข้อมูล (masking)', 8::smallint, true),
    ('8.12', 'Data leakage prevention', 'การป้องกันข้อมูลรั่วไหล (DLP)', 8::smallint, true),
    ('8.13', 'Information backup', 'การสำรองข้อมูล', 8::smallint, false),
    ('8.14', 'Redundancy of information processing facilities', 'ความซ้ำซ้อนของระบบประมวลผล', 8::smallint, false),
    ('8.15', 'Logging', 'การบันทึกล็อก', 8::smallint, false),
    ('8.16', 'Monitoring activities', 'การเฝ้าติดตามกิจกรรม', 8::smallint, true),
    ('8.17', 'Clock synchronization', 'การซิงโครไนซ์นาฬิกา', 8::smallint, false),
    ('8.18', 'Use of privileged utility programs', 'การใช้โปรแกรมอรรถประโยชน์สิทธิ์สูง', 8::smallint, false),
    ('8.19', 'Installation of software on operational systems', 'การติดตั้งซอฟต์แวร์บนระบบที่ใช้งานจริง', 8::smallint, false),
    ('8.20', 'Networks security', 'ความมั่นคงของเครือข่าย', 8::smallint, false),
    ('8.21', 'Security of network services', 'ความมั่นคงของบริการเครือข่าย', 8::smallint, false),
    ('8.22', 'Segregation of networks', 'การแบ่งแยกเครือข่าย', 8::smallint, false),
    ('8.23', 'Web filtering', 'การกรองเว็บ', 8::smallint, true),
    ('8.24', 'Use of cryptography', 'การใช้การเข้ารหัสและการจัดการกุญแจ', 8::smallint, false),
    ('8.25', 'Secure development life cycle', 'วงจรการพัฒนาที่มั่นคง', 8::smallint, false),
    ('8.26', 'Application security requirements', 'ข้อกำหนดความมั่นคงของแอปพลิเคชัน', 8::smallint, false),
    ('8.27', 'Secure system architecture and engineering principles', 'หลักการออกแบบสถาปัตยกรรมที่มั่นคง', 8::smallint, false),
    ('8.28', 'Secure coding', 'การเขียนโค้ดที่มั่นคง', 8::smallint, true),
    ('8.29', 'Security testing in development and acceptance', 'การทดสอบความมั่นคงระหว่างพัฒนาและตรวจรับ', 8::smallint, false),
    ('8.30', 'Outsourced development', 'การพัฒนาโดยผู้รับจ้างภายนอก', 8::smallint, false),
    ('8.31', 'Separation of development, test and production environments', 'การแยกสภาพแวดล้อม dev / test / production', 8::smallint, false),
    ('8.32', 'Change management', 'การจัดการการเปลี่ยนแปลง', 8::smallint, false),
    ('8.33', 'Test information', 'ข้อมูลที่ใช้ทดสอบ', 8::smallint, false),
    ('8.34', 'Protection of information systems during audit testing', 'การป้องกันระบบระหว่างการตรวจประเมิน', 8::smallint, false)
) as v(code, title_en, title_th, category, is_new)
where s.code = 'ISO/IEC 27001' and s.version = '2022'
on conflict (standard_id, code) do update
set title_en    = excluded.title_en,
    title_th    = excluded.title_th,
    category    = excluded.category,
    is_new_2022 = excluded.is_new_2022,
    source_ref  = excluded.source_ref;
