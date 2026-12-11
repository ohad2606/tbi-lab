import { adminMessagesHe } from '@tbi-lab/admin-client/messages';
import type { MessageKey } from './messages.en.js';

/**
 * Hebrew message catalogue. Typed against the English key set, so a missing key is a compile
 * error as well as a test failure. Technical terms and unit symbols stay as used
 * professionally in Hebrew (Ω, V, A, Esc, R, Delete).
 */
export const he: Record<MessageKey, string> = {
  'app.loading': 'טוען…',
  'a11y.skipToMain': 'דלג לתוכן הראשי',
  'editor.heading': 'עורך המעגלים',
  'app.descriptor': 'סביבת עבודה הנדסית לאלקטרוניקה',
  'app.storageUnavailable':
    'TBI Lab אינו יכול להשתמש באחסון המקומי של הדפדפן (ייתכן שהוא חסום, למשל בחלון גלישה פרטית), ולכן לא ניתן לשמור כאן פרויקטים. דבר לא שונה. אפשרו אחסון לאתר או השתמשו בחלון רגיל, ואז טענו מחדש.',

  'home.title': 'פרויקטים',
  'home.new.heading': 'פרויקט חדש',
  'home.new.nameLabel': 'שם הפרויקט',
  'home.new.defaultName': 'פרויקט ללא שם',
  'home.new.defaultNameN': 'פרויקט ללא שם {n}',
  'home.new.create': 'יצירת פרויקט',
  'board.picker.legend': 'בחרו לוח',
  'board.picker.uno.desc': 'רץ כאן בדפדפן. זה הלוח של השיעורים.',
  'board.picker.esp32.desc': 'רץ על השרת שלנו. בניית הקוד הראשונה יכולה לקחת כדקה.',
  'board.picker.uno.descAnon': 'רץ כאן בדפדפן. בלי התחברות רצות רק הדוגמאות המוכנות.',
  'board.picker.esp32.descAnon':
    'רץ על השרת שלנו, ולכן כדי להריץ צריך להתחבר. את המעגל והקוד אפשר לבנות גם בלי זה.',
  'board.picker.none.name': 'בלי לוח: מעגל בלבד',
  'board.picker.none.desc': 'ספק כוח, נגדים, נוריות ומדידות. רץ בדפדפן.',
  'home.firstLesson.title': 'השיעור הראשון: נורית מהבהבת',
  'home.firstLesson.body':
    'פותחים מעגל מוכן עם {board}, לוחצים על הפעלה ורואים את הנורית בפין D13 מהבהבת.',
  'home.firstLesson.meta': 'כדקה · רץ בדפדפן',
  'home.firstLesson.metaAnon': 'כדקה · בלי חשבון · רץ בדפדפן',
  'home.firstLesson.open': 'התחלת השיעור',
  'home.firstLesson.opened': 'השיעור נפתח. לחצו על הפעלה כדי להתחיל.',
  'library.examples.boardLabel': 'לוח:',
  'board.created': 'הפרויקט נוצר עם {board}.',
  'board.change.open': 'החלפת לוח…',
  'board.change.title': 'החלפת לוח',
  'board.change.removed': '{n} חוטים יוסרו, כי לפינים שלהם אין מקבילה ב-{board}:',
  'board.change.removed.one': 'חוט אחד יוסר, כי לפין שלו אין מקבילה ב-{board}:',
  'board.change.removed.none': '{n} חוטים יוסרו יחד עם הלוח:',
  'board.change.removed.none.one': 'חוט אחד יוסר יחד עם הלוח:',
  'board.change.noneRemoved': 'אף חוט לא יוסר.',
  'board.change.kept': 'חוטי GND נשארים מחוברים.',
  'board.change.code': 'הקוד של {old} לא עובר ללוח החדש. ביטול (Ctrl+Z) מחזיר הכול.',
  'board.change.why':
    'למה? ב-ESP32 הפינים הם מספרי GPIO, וב-Uno הם D0–D13 ו-A0–A5. אותו מספר הוא לא אותו פין, ולכן לא מנחשים. פיני Uno נותנים 5V ופיני ESP32 ‏3.3V: בדקו את ערכי הנגדים.',
  'board.change.whySummary': 'למה?',
  'board.change.export': 'הורדת עותק קודם',
  'board.change.confirm': 'החלפת הלוח',
  'board.change.cancel': 'ביטול',
  'board.change.same': 'זה כבר הלוח של הפרויקט הזה.',
  'board.change.running': 'קודם עצרו את ההרצה.',
  'board.change.done': 'הלוח הוחלף ל-{board}. {n} חוטים הוסרו.',
  'board.change.done.one': 'הלוח הוחלף ל-{board}. חוט אחד הוסר.',
  'palette.unavailable.one_board': 'בפרויקט כבר יש לוח. השתמשו ב"החלפת לוח".',
  'home.recent.heading': 'פרויקטים אחרונים',
  'home.recent.empty': 'אין עדיין פרויקטים. צרו פרויקט כדי להתחיל.',
  'home.recent.updated': 'שונה לאחרונה {date}',
  'home.browserNote': 'הפרויקטים נשמרים בדפדפן זה, במכשיר זה.',

  'topbar.projects': 'פרויקטים',
  'topbar.projectName': 'שם הפרויקט',
  'topbar.language': 'שפה',
  'topbar.language.beta': 'בטא',
  'topbar.signOut': 'יציאה',
  'deployment.devBadge': 'DEV',
  'deployment.devBadgeTitle': 'סביבת פיתוח',
  'deployment.devStrip': 'סביבת פיתוח, לא סביבת הייצור. לבדיקות בלבד.',
  'deployment.preview': 'תצוגה מקדימה {name} · ניסיונית',
  'deployment.previewNote':
    'תצוגה מקדימה ניסיונית, נפרדת מהסביבה המאומתת. הפרויקטים שלה נשמרים בנפרד.',
  'menu.button': 'תפריט',
  'menu.newProject': 'פרויקט חדש…',
  'menu.export': 'ייצוא פרויקט',
  'home.import.lead': 'או המשיכו מקובץ ⁦.tbilab⁩:',

  'save.saved': 'כל השינויים נשמרו',
  'save.saving': 'שומר…',
  'save.error': 'השמירה נכשלה',
  'save.retry': 'ניסיון חוזר',
  'notice.dismiss': 'סגירה',

  'palette.heading': '[[components]]',
  'palette.hint': 'בחרו רכיב ולחצו על משטח השרטוט כדי למקם אותו.',

  'connections.title': 'חיבורים (רשימת טקסט)',
  'connections.parts': 'רכיבים',
  'connections.nets': 'רשתות',
  'connections.noParts': 'אין רכיבים.',
  'connections.noNets': 'אין פינים מחוברים.',
  'connections.col.part': 'רכיב',
  'connections.col.type': 'סוג',
  'connections.col.value': 'ערך',
  'connections.col.unconnected': 'פינים לא מחוברים',
  'connections.none': 'אין',
  'connections.ground': 'אדמה (GND)',
  'connections.net': 'רשת {n}',
  'connections.netSupply': 'רשת {n}, פס אספקה (+)',
  'connections.partsCaption': 'רכיבים וערכיהם, {n} בסך הכול',
  'connections.region': 'רשימת חיבורים בטקסט',
  'connections.connect.title': 'חיבור שתי נקודות',
  'connections.connect.hint':
    'בחרו רכיב ופין לכל קצה ולחצו על חיבור. התוצאה זהה לגרירת חוט בין שני פינים.',
  'connections.connect.first': 'נקודה ראשונה',
  'connections.connect.second': 'נקודה שנייה',
  'connections.connect.part': 'רכיב',
  'connections.connect.pin': 'פין',
  'connections.connect.choose': 'בחרו…',
  'connections.connect.button': 'חיבור',
  'connections.connect.needFirst': 'בחרו רכיב ופין לנקודה הראשונה.',
  'connections.connect.needSecond': 'בחרו רכיב ופין לנקודה השנייה.',
  'connections.select': 'בחירת {ref} על משטח השרטוט',
  'canvas.label': 'משטח השרטוט',
  'canvas.controls': 'פקדי תצוגת המעגל',
  'view.messages': 'הודעות התצוגה',
  'view.messages.scrollUp': 'גלילת ההודעה למעלה',
  'view.messages.scrollDown': 'גלילת ההודעה למטה',
  'canvas.zoomIn': 'הגדלה',
  'canvas.zoomOut': 'הקטנה',
  'canvas.zoomFit': 'התאמה לתצוגה',
  'canvas.hint.wire':
    'גררו קטע ישר של החוט כדי להזיז אותו, או השתמשו בהזזת מקטע בחלונית המאפיינים. הקצוות נשארים מחוברים. Delete מוחק אותו.',
  'canvas.overlayLimit':
    'השרטוט גדול מדי כדי לסמן כל הצטלבות ונקודת הסתעפות: חלק מגשרי הקווים ומנקודות הצומת אינם משורטטים. החיבורים הם בדיוק כפי שהם משורטטים.',
  'canvas.routeConflict':
    'חלק מהחוטים משורטטים במקום שבו הם עשויים להיראות מחוברים. הם אינם מחוברים שם: רק קצוות חוטים על [[terminal]] ונקודות [[junction]] יוצרים חיבור. החוטים המסומנים (קו מקווקו סביבם):',
  'canvas.routeConflict.wire': 'לאורך חוט של רשת אחרת או אל תוכו: {ids}',
  'canvas.routeConflict.pin': 'מעל [[pin]] של רשת אחרת: {ids}',
  'canvas.routeConflict.body': 'דרך גוף של רכיב שאינם מחוברים אליו (משורטטים מאחוריו): {ids}',
  'canvas.routeConflict.stacked':
    '[[terminal]] של רכיבים שונים משורטטים זה על זה, ואינם מחוברים: {ids}',
  'canvas.routeConflict.unchecked':
    'השרטוט גדול מדי כדי לבדוק כל חוט אם הוא עשוי להיראות מחובר. לא נבדקו: {ids}. רק קצוות חוטים על [[terminal]] ונקודות [[junction]] יוצרים חיבור.',
  'canvas.routeConflict.wireTitle':
    'חוט {id}: משורטט במקום שבו הוא עשוי להיראות מחובר; הוא אינו מחובר שם',
  'canvas.routeLimit':
    'הפרויקט גדול מאוד: {count} חוטים משורטטים בצורה פשוטה (הם עשויים לעבור קרוב לפינים או לחוטים אחרים). החיבורים הם בדיוק כפי שהם משורטטים.',
  'canvas.hint.several':
    'בחירה של כמה פריטים. {enter} או לחיצה מוסיפים רכיב או מסירים אותו. לחיצה על החלק הנע של [[toggleSwitch]] (או של [[pushButton]] בזמן ריצה) עדיין מפעילה אותו. {esc} מנקה ויוצא מהמצב; הכפתור "בחירה של כמה פריטים" יוצא ממנו ושומר את הבחירה.',
  'multi.tool': 'בחירה של כמה פריטים',
  'multi.on': 'בחירה של כמה פריטים פעילה. {selected}',
  'multi.off': 'בחירה של כמה פריטים כבויה',
  'multi.cleared': 'הבחירה נוקתה. בחירה של כמה פריטים כבויה',
  'multi.offThen': 'בחירה של כמה פריטים כבויה. {said}',
  'multi.partChosen': '{ref} נבחר',
  'multi.list.hint': 'בחירה של כמה פריטים: כפתור ברשימה מוסיף את הפריט שלו לבחירה או מסיר אותו.',
  'multi.list.added': '{item} נוסף לבחירה. {count}',
  'multi.list.removed': '{item} הוסר מהבחירה. {count}',
  'multi.part.selected': 'נבחר',
  'multi.part.notSelected': 'לא נבחר',
  'multi.count.none': 'לא נבחרו פריטים',
  'multi.count.one': 'נבחר פריט אחד',
  'canvas.hint.idle': 'לחצו על [[terminal]] כדי להתחיל חוט. גררו על שטח ריק כדי לבחור.',
  'canvas.hint.placing': 'לחצו על משטח השרטוט כדי למקם. Esc לביטול.',
  'canvas.hint.wiring':
    'לחצו על הדק, צומת או חוט כדי לסיים. לחיצה על שטח ריק מוסיפה פינה. Esc לביטול.',
  'canvas.hint.running':
    'הסימולציה פועלת: בחרו [[component]] כדי לראות את ערכיו. עצרו כדי לשנות את המעגל.',
  'canvas.componentLabel': '{ref}, {type}',
  // WCAG 2.5.3: the reference and the text drawn beside the part come first, together.
  'canvas.componentLabelWithText': '{ref}, {text}, {type}',
  'canvas.partToggled': '{id}, המצב: {state}.',
  'canvas.junctionLabel': '[[junction]] {id}',
  'canvas.partSelected': 'הרכיב {id} נבחר. ההגדרות שלו נמצאות בחלונית המאפיינים.',

  'component.instrument.lab_psu.name': 'ספק כוח מעבדתי',
  'component.component.ground.name': '[[ground]]',
  'component.component.resistor.name': 'נגד',
  'component.component.led.name': 'נורית LED',
  'component.component.diode.name': '[[diode]]',
  'component.component.push_button.name': '[[pushButton]]',
  'component.component.toggle_switch.name': '[[toggleSwitch]]',

  'terminal.positive': 'חיובי (+)',
  'terminal.negative': 'שלילי (−)',
  'terminal.ref': 'ייחוס',
  'terminal.a': '[[terminal]] a',
  'terminal.b': '[[terminal]] b',
  'terminal.anode': 'אנודה',
  'terminal.cathode': 'קתודה',

  'param.setpointVoltage': 'מתח מכוון',
  'param.currentLimit': 'הגבלת זרם',
  'param.outputEnabled': 'יציאה פעילה',
  'param.resistance': 'התנגדות',
  'param.model': 'דגם',
  'param.closed': '[[toggleSwitch]] סגור',
  'model.diode.vishay_1n4148': 'דיודת אות קטן 1N4148 (Vishay)',
  'model.led.vishay_tlhr5400': 'אדומה 5 מ"מ (Vishay TLHR5400)',
  'model.led.vishay_tlhy5400': 'צהובה 5 מ"מ (Vishay TLHY5400)',
  'model.led.vishay_tlhg4900': 'ירוקה 3 מ"מ (Vishay TLHG4900)',

  // ---- Sprint 10: approved component families (PM-6 revision) ----
  'component.component.rgb_led.name': 'נורית RGB',
  'component.component.photoresistor.name': '[[photoresistor]]',
  'component.component.buzzer.name': '[[buzzer]]',
  'component.component.relay.name': '[[relay]]',
  'terminal.red': 'אנודה אדומה (R)',
  'terminal.green': 'אנודה ירוקה (G)',
  'terminal.blue': 'אנודה כחולה (B)',
  'terminal.commonCathode': 'קתודה משותפת (K)',
  'terminal.coil1': 'סליל (A1)',
  'terminal.coil2': 'סליל (A2)',
  'terminal.com': 'משותף (COM)',
  'terminal.no': 'פתוח במנוחה (NO)',
  'terminal.nc': 'סגור במנוחה (NC)',
  'param.illuminance': 'אור על התא (עוצמת הארה)',
  'model.rgb_led.kingbright_wp154a4sureqbfzgc': 'קתודה משותפת 5 מ"מ (Kingbright WP154A4SUREQBFZGC)',
  'model.ldr.senba_gl5528': 'תא CdS 5 מ"מ (GL5528)',
  'model.buzzer.cui_cem_1205_ic': 'אקטיבי 5 V, 12 מ"מ (CUI Devices CEM-1205-IC)',
  'component.component.piezo_passive.name': 'זמזם פיאזו פסיבי',
  'model.piezo.same_sky_cpt_3095c_300': 'פיאזו פסיבי, 30 מ"מ (Same Sky CPT-3095C-300)',
  'model.relay.songle_srd_05vdc_sl_c': 'סליל 5 V, SPDT (Songle SRD-05VDC-SL-C)',
  'component.logic.gate_and.name': 'שער AND',
  'component.logic.gate_nand.name': 'שער NAND',
  'component.logic.gate_or.name': 'שער OR',
  'component.logic.gate_nor.name': 'שער NOR',
  'component.logic.gate_xor.name': 'שער XOR',
  'component.logic.gate_not.name': 'שער NOT (מהפך)',
  'model.logic.sn74lvc1g08': 'TI SN74LVC1G08, SOT-23-5 על כרטיס מתאם',
  'model.logic.sn74lvc1g00': 'TI SN74LVC1G00, SOT-23-5 על כרטיס מתאם',
  'model.logic.sn74lvc1g32': 'TI SN74LVC1G32, SOT-23-5 על כרטיס מתאם',
  'model.logic.sn74lvc1g02': 'TI SN74LVC1G02, SOT-23-5 על כרטיס מתאם',
  'model.logic.sn74lvc1g86': 'TI SN74LVC1G86, SOT-23-5 על כרטיס מתאם',
  'model.logic.sn74lvc1g04': 'TI SN74LVC1G04, SOT-23-5 על כרטיס מתאם',
  'terminal.logic_a': 'כניסה A',
  'terminal.logic_b': 'כניסה B',
  'terminal.logic_y': 'יציאה Y',
  'terminal.logic_gnd': '[[ground]]',
  // Exploration Foundation L3: רכיב לוגי במארז (TI SN74LVC08A, ארבעה שערי AND בעלי שתי כניסות).
  'component.logic.quad_and.name': 'רכיב ארבעה שערי AND (‏4 × 2 כניסות)',
  'model.logic.sn74lvc08a': 'TI SN74LVC08A, SOIC-14 על כרטיס מתאם',
  'terminal.logic_a1': 'שער 1 כניסה A (1A)',
  'terminal.logic_b1': 'שער 1 כניסה B (1B)',
  'terminal.logic_y1': 'שער 1 יציאה Y (1Y)',
  'terminal.logic_a2': 'שער 2 כניסה A (2A)',
  'terminal.logic_b2': 'שער 2 כניסה B (2B)',
  'terminal.logic_y2': 'שער 2 יציאה Y (2Y)',
  'terminal.logic_a3': 'שער 3 כניסה A (3A)',
  'terminal.logic_b3': 'שער 3 כניסה B (3B)',
  'terminal.logic_y3': 'שער 3 יציאה Y (3Y)',
  'terminal.logic_a4': 'שער 4 כניסה A (4A)',
  'terminal.logic_b4': 'שער 4 כניסה B (4B)',
  'terminal.logic_y4': 'שער 4 יציאה Y (4Y)',
  'sim.part.current.a1': 'כניסה 1A',
  'sim.part.current.b1': 'כניסה 1B',
  'sim.part.current.y1': 'זרם יציאה (1Y)',
  'sim.part.current.a2': 'כניסה 2A',
  'sim.part.current.b2': 'כניסה 2B',
  'sim.part.current.y2': 'זרם יציאה (2Y)',
  'sim.part.current.a3': 'כניסה 3A',
  'sim.part.current.b3': 'כניסה 3B',
  'sim.part.current.y3': 'זרם יציאה (3Y)',
  'sim.part.current.a4': 'כניסה 4A',
  'sim.part.current.b4': 'כניסה 4B',
  'sim.part.current.y4': 'זרם יציאה (4Y)',
  'palette.group.logic': 'לוגיקה',
  'library.examples.category.logic': 'לוגיקה ספרתית',
  'sim.part.state.gateOutput': 'יציאה',
  'sim.part.state.gateOutput.high': 'HIGH',
  'sim.part.state.gateOutput.low': 'LOW',
  'sim.part.state.gateOutput.x': 'לא ידוע (X)',
  'sim.part.state.gateOutput.off': 'כבוי (ללא הזנה)',
  'sim.part.state.input_a': 'כניסה A',
  'sim.part.state.input_a.high': 'HIGH',
  'sim.part.state.input_a.low': 'LOW',
  'sim.part.state.input_a.x': 'לא ידוע (X): בין V_IL ל-V_IH',
  'sim.part.state.input_b': 'כניסה B',
  'sim.part.state.input_b.high': 'HIGH',
  'sim.part.state.input_b.low': 'LOW',
  'sim.part.state.input_b.x': 'לא ידוע (X): בין V_IL ל-V_IH',
  'sim.part.state.supplyV': 'מתח הזנה (V_CC − GND)',
  'sim.part.state.outputModel': 'אופיין היציאה',
  'sim.part.state.outputModel.tabulated': 'מובטח (נקודות הבדיקה של גיליון הנתונים במתח זה)',
  'sim.part.state.outputModel.ranged': 'מובטח רק עד 100 µA במתח זה',
  'sim.part.state.outputModel.class':
    'חסם תחתון מובטח: נקודות גיליון הנתונים של 3 V על פני תחום 3.3 V ± 0.3 V (רכיב אמיתי מספק לפחות זאת)',
  'sim.part.state.outputValidA': 'מאופיין עד',
  'sim.part.state.iccMaxA': 'חסם זרם ההזנה במנוחה (מגיליון הנתונים, לא כלול למעלה)',
  'sim.part.current.y': 'זרם יציאה (Y)',
  'sim.part.current.vcc': 'זרם בפין ההזנה (V_CC)',
  'sim.part.current.gnd': 'זרם בפין האדמה (GND)',
  'sim.results.unknown':
    'לא ידוע: רמה לוגית לא מוגדרת מגיעה לרכיב הזה, ולכן לא מוצג ערך. בדקו את הכניסות הלוגיות המסומנות כלא ידועות (X).',
  'sim.error.logic_input_floating':
    '{components}: דבר אינו מזין את כניסה {pin}: שום מסלול נגדי או מקור אינו מגיע אליה. ייתכן שאינה מחוברת, או שהיא מחוברת רק דרך רכיבים שאינם קובעים רמה (נורית LED, דיודה, צומת של טרנזיסטור, זמזם או קבל). לכניסת CMOS צפה אין רמה מוגדרת. חברו אותה לאות, ל-V_CC או ל-GND, או דרך נגד pull-up או pull-down.',
  'sim.error.logic_supply_undriven':
    '{components}: פין {pin} שלו מוזן רק דרך רכיבים שאינם קובעים מתח (נורית LED, דיודה, צומת של טרנזיסטור או קבל). זרם ההזנה של הרכיב עצמו (I_CC) אינו מדומה, ולכן המתח על רכיב כזה, וממילא מתח ההזנה, אינו מוגדר: המעגל אינו מדומה. הזינו את {pin} ישירות ממקור מתח, דרך חוט או מתג סגור.',
  'sim.error.logic_supply_missing':
    '{components}: ‏V_CC או GND אינם מחוברים. [[logicGate]] צריך שפיני ההזנה שלו יהיו מחוברים.',
  'sim.error.logic_supply_uncharacterized':
    '{components}: מתח ההזנה הוא {supply}, וגיליון הנתונים אינו מאפיין אותו (‎1.65–1.95 V, ‏2.3–2.7 V, ‏3.0–3.6 V או 4.5–5.5 V). הסימולטור אינו ממציא ספים בין שורות גיליון הנתונים.',
  'sim.error.logic_output_uncharacterized':
    '{components}: במתח {supply} גיליון הנתונים מבטיח את היציאה רק עד {limit}, והעומס הזה צורך {current}, או שהיציאה נדחפת מעבר לפס ההזנה שלה. השתמשו בעומס קל יותר, או במתח שבו היציאה מאופיינת לעומסים אמיתיים (1.65 V, ‏2.3 V או 4.5 V בדיוק, או 3.0–3.6 V).',
  'sim.error.logic_feedback_unsupported':
    '{components}: יציאה לוגית מוזנת חזרה לרשת שלה (נעילה או מתנד). התנהגותה תלויה בהשהיית ההתפשטות, שגרסה זו אינה מדמה.',
  'sim.error.logic_unknown_state':
    '{components}: רמה לוגית לא מוגדרת מגיעה אל {pin}, שחייב להיות לו ערך מוגדר. בדקו את הכניסות הלוגיות המסומנות כלא ידועות (X).',
  'sim.error.logic_unpowered_uncharacterized':
    '{components}: ‏V_CC הוא 0 V (ללא הזנה). גיליון הנתונים של רכיב זה אינו נותן מפרט למצב ללא הזנה (אין I_off), ולכן רכיב ללא הזנה אינו מדומה. הפעילו את ההזנה שלו.',
  'sim.error.logic_input_undefined':
    '{components}: כניסה {pin} נמצאת ב-{voltage}, בין {vil} ל-{vih} ‏({vccEq}). גיליון הנתונים אינו נותן רמה לוגית ואינו נותן זרם הזנה לכניסה במצב זה, ולכן המעגל אינו מדומה. הביאו את הכניסה לרמה תקפה (V_IL ומטה, או V_IH ומעלה).',
  'sim.error.logic_input_out_of_range':
    '{components}: כניסה {pin} נמצאת ב-{voltage}, מחוץ לתחום הכניסה המומלץ 0–5.5 V, שבו גיליון הנתונים אינו מפרט את התנהגות הרכיב.',
  'sim.error.logic_input_floating.sn74lvc08a':
    '{components}: דבר אינו מזין את כניסה {pin}: שום מסלול נגדי או מקור אינו מגיע אליה (ייתכן שאינה מחוברת, או שהיא מחוברת רק דרך נורית LED, דיודה, צומת של טרנזיסטור, זמזם או קבל). גיליון הנתונים של SN74LVC08A דורש שכל כניסה שאינה בשימוש, כולל כניסות של שערים שאינם בשימוש, תוחזק ב-V_CC או ב-GND. חברו אותה לאות, ל-V_CC או ל-GND, או דרך נגד pull-up או pull-down.',
  'sim.error.logic_supply_uncharacterized.sn74lvc08a':
    '{components}: מתח ההזנה הוא {supply}, וגיליון הנתונים של SN74LVC08A אינו מאפיין אותו (‎1.65–1.95 V או 2.3–3.6 V). הסימולטור אינו ממציא ספים בין שורות גיליון הנתונים.',
  'sim.error.logic_output_uncharacterized.sn74lvc08a':
    '{components}: במתח {supply} גיליון הנתונים של SN74LVC08A מבטיח את יציאה {pin} רק עד {limit}, היוצא מיציאה במצב HIGH או נכנס ליציאה במצב LOW; כאן עובר בה {current}, או שהיא נדחפת מעבר לפס ההזנה שלה. עומסים אמיתיים מאופיינים רק ב-1.65 V, ‏2.3 V, ‏2.7 V או 3.0 V בדיוק.',
  // Sprint 21 (Phase 3): logic guarantee bounds.
  'sim.error.logic_supply_current_uncharacterized':
    '{components}: במסלול ההזנה שלו יש התנגדות, ולכן זרם ההזנה במנוחה של הרכיב עצמו (I_CC, שאינו חלק מהפתרון) מזיז את מתח ההזנה. גיליון הנתונים חוסם את I_CC כשכל הכניסות ב-5.5 V או ב-GND ‏(V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: שורת ΔI_CC בגיליון, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); {reason} ללא חסם, מתח ההזנה וכל רמה שתלויה בו אינם מובטחים: המעגל אינו מדומה. הזינו את V_CC ישירות מהספק (חוט או מתג סגור), או השאירו כל כניסה בטווח 0.6 V מ-GND או מ-V_CC.',
  'sim.error.logic_supply_current_uncharacterized.sn74lvc1g86':
    '{components}: במסלול ההזנה שלו יש התנגדות, ולכן זרם ההזנה במנוחה של הרכיב עצמו (I_CC, שאינו חלק מהפתרון) מזיז את מתח ההזנה. גיליון הנתונים של SN74LVC1G86 חוסם את I_CC כשכל הכניסות ב-V_CC או ב-GND ‏(V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: שורת ΔI_CC בגיליון, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); {reason} ללא חסם, מתח ההזנה וכל רמה שתלויה בו אינם מובטחים: המעגל אינו מדומה. הזינו את V_CC ישירות מהספק (חוט או מתג סגור), או השאירו כל כניסה בטווח 0.6 V מ-GND או מ-V_CC.',
  'sim.error.logic_supply_current_uncharacterized.sn74lvc08a':
    '{components}: במסלול ההזנה שלו יש התנגדות, ולכן זרם ההזנה במנוחה של הרכיב עצמו (I_CC, שאינו חלק מהפתרון) מזיז את מתח ההזנה. גיליון הנתונים של SN74LVC08A חוסם את I_CC רק ב-V_CC = 3.6 V כשכל הכניסות ב-V_CC או ב-GND; {reason} ללא חסם, מתח ההזנה וכל רמה שתלויה בו אינם מובטחים: המעגל אינו מדומה. הזינו את V_CC ישירות מהספק (חוט או מתג סגור).',
  // Sprint 22 Q1 (owner decision).
  'sim.error.logic_supply_current_uncharacterized.limit':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של השער עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים חוסם את I_CC כשכל הכניסות ב-5.5 V או ב-GND (מאפיינים חשמליים §5.5, ‏I_CC: ‏V_I = 5.5 V או GND, ‏I_O = 0, ‏V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: §5.5 ‏ΔI_CC, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); {reason} ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. השאירו כל כניסה של השער בטווח 0.6 V מ-GND או מ-V_CC (יציאת שער, מתג עם נגד משיכה לאדמה של עד כ-100 kΩ, או פס הזנה), כש-V_CC ב-3.0–5.5 V.',
  'sim.error.logic_supply_current_uncharacterized.limit.sn74lvc1g86':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של השער עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים של SN74LVC1G86 חוסם את I_CC כשכל הכניסות ב-V_CC או ב-GND (מאפיינים חשמליים §5.5, ‏I_CC: ‏V_I = V_CC או GND, ‏I_O = 0, ‏V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: §5.5 ‏ΔI_CC, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); {reason} ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. השאירו כל כניסה של השער בטווח 0.6 V מ-GND או מ-V_CC (יציאת שער, מתג עם נגד משיכה לאדמה של עד כ-100 kΩ, או פס הזנה), כש-V_CC ב-3.0–5.5 V.',
  'sim.error.logic_supply_current_uncharacterized.limit_input':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של השער עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים חוסם את I_CC כשכל הכניסות ב-5.5 V או ב-GND (מאפיינים חשמליים §5.5, ‏I_CC: ‏V_I = 5.5 V או GND, ‏I_O = 0, ‏V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: §5.5 ‏ΔI_CC, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); כאן כניסה {pin} עלולה לצאת מהמתחים והטווחים האלה (5.5 V או GND בסבולת המנוע של 1 mV, או בטווח 0.6 V מ-GND או מ-V_CC), למשל בגלל זליגת הכניסה דרך נגד גדול. ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. השאירו כל כניסה של השער בטווח 0.6 V מ-GND או מ-V_CC (יציאת שער, מתג עם נגד משיכה לאדמה של עד כ-100 kΩ, או פס הזנה).',
  'sim.error.logic_supply_current_uncharacterized.limit_input.sn74lvc1g86':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של השער עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים של SN74LVC1G86 חוסם את I_CC כשכל הכניסות ב-V_CC או ב-GND (מאפיינים חשמליים §5.5, ‏I_CC: ‏V_I = V_CC או GND, ‏I_O = 0, ‏V_CC ‏1.65–5.5 V); כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו: §5.5 ‏ΔI_CC, כניסה אחת ב-V_CC − 0.6 V, המיושמת על כל הטווח — הנחה הנדסית, החלטת בעלים S29-D1); כאן כניסה {pin} עלולה לצאת מהמתחים והטווחים האלה (V_CC או GND בסבולת המנוע של 1 mV, או בטווח 0.6 V מ-GND או מ-V_CC), למשל בגלל זליגת הכניסה דרך נגד גדול. ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. השאירו כל כניסה של השער בטווח 0.6 V מ-GND או מ-V_CC (יציאת שער, מתג עם נגד משיכה לאדמה של עד כ-100 kΩ, או פס הזנה).',
  'sim.error.logic_supply_current_uncharacterized.limit.sn74lvc08a':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של הרכיב עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים של SN74LVC08A חוסם את I_CC ב-V_CC = 3.6 V כשכל הכניסות ב-V_CC או ב-GND (מאפיינים חשמליים §5.7, ‏I_CC: ‏V_I = V_CC או GND, ‏I_O = 0); כשכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו, §5.7 ‏ΔI_CC, הנחה הנדסית, החלטת בעלים S29-D1), ורק כשאף יציאה אינה נושאת זרם (I_O = 0); {reason} ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. כוונו את הספק ל-3.6 V והחזיקו את כל הכניסות, כולל אלה של שערים שאינם בשימוש, ב-V_CC או ב-GND.',
  'sim.error.logic_supply_current_uncharacterized.limit_input.sn74lvc08a':
    '{components}: האם הספק נשאר בתוך מגבלת הזרם שלו תלוי בזרם שהוא מספק, וזרם זה כולל את זרם ההזנה במנוחה של הרכיב עצמו (I_CC, שאינו חלק מהפתרון). גיליון הנתונים של SN74LVC08A חוסם את I_CC ב-V_CC = 3.6 V כשכל הכניסות ב-V_CC או ב-GND (מאפיינים חשמליים §5.7, ‏I_CC: ‏V_I = V_CC או GND, ‏I_O = 0); כשכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, המנוע חוסם אותו ב-I_CC + ΔI_CC (‏500 µA לכל כניסה כזו, §5.7 ‏ΔI_CC, הנחה הנדסית, החלטת בעלים S29-D1), ורק כשאף יציאה אינה נושאת זרם (I_O = 0); כאן כניסה {pin} עלולה לצאת מהמתחים והטווחים האלה. ללא חסם זה זרם הספק אינו ידוע, ולכן מגבלת הזרם אינה מובטחת: המעגל אינו מדומה. כוונו את הספק ל-3.6 V והשאירו כל כניסה, כולל אלה של שערים שאינם בשימוש, בטווח 0.6 V מ-V_CC או מ-GND.',
  'sim.bound.reason.notInputs':
    'כאן כניסה אינה במתחים האלה, וגם לא בטווח 0.6 V מ-GND או מ-V_CC כשמתח ההזנה בשורת ΔI_CC.',
  'sim.bound.reason.notSupply': 'כאן מתח ההזנה מחוץ לשורה הזו.',
  'sim.bound.reason.notLeakage':
    'כאן לזרם הזליגה של הכניסות, שחוזר דרך פיני ההזנה, אין חסם במתח הזנה זה.',
  'sim.error.logic_supply_not_guaranteed':
    '{components}: בתוך החסמים של גיליון הנתונים ({causes}) מתח ההזנה יכול להגיע ל-{worst} (בסימולציה: {supply}), מחוץ לשורת גיליון הנתונים שלפיה התוצאה מחושבת ({range}). הרמות הנגזרות ממנו אינן מובטחות, ולכן המעגל אינו מדומה. הקטינו את ההתנגדות במסלול ההזנה, או הזינו את V_CC ישירות מהספק.',
  'sim.error.logic_supply_not_guaranteed.limit':
    '{components}: בתוך החסמים של גיליון הנתונים ({causes}) ספק זה עשוי להידרש לספק עד {current}, יותר ממגבלת הזרם שלו ({limit}); המתח שלו, והרמות שתלויות בו, אינם מובטחים אז, ולכן המעגל אינו מדומה. הגדילו את מגבלת הזרם, או הקטינו את העומס.',
  'sim.error.logic_supply_not_guaranteed.sink':
    '{components}: בתוך החסמים של גיליון הנתונים ({causes}) ספק זה, המכוון למתח קבוע, עשוי להידרש לבלוע עד {current} — למשל זרם זליגה של כניסות או זליגה אחרת החוזרת אליו. מודל ספק המעבדה אינו יכול לבלוע זרם, ולכן המעגל אינו מדומה. הוסיפו עומס קטן על יציאת הספק (למשל נגד פריקה) כך שיספק תמיד יותר מכך.',
  'sim.error.logic_supply_current_uncharacterized.loaded':
    '{components}: ביציאה {pin} עובר כאן זרם, וגיליון הנתונים של SN74LVC08A נותן את זרם ההזנה במנוחה I_CC רק ב-I_O = 0 (מאפיינים חשמליים §5.7: ‏V_I = V_CC או GND, ‏I_O = 0, ‏V_CC = 3.6 V); אין בו כלל ל-I_CC כשיציאה נושאת עומס. זרם הספק, ולכן גם מגבלת הזרם של הספק, אינם מובטחים: המעגל אינו מדומה. השאירו את יציאות המארז ללא עומס, או השתמשו בשערים בודדים (SN74LVC1G…), שגיליונות הנתונים שלהם מציינים את כלל ההזנה ליציאה נושאת עומס (§8.2.1.1).',
  'sim.error.logic_input_leakage_uncharacterized.limit':
    '{components}: כניסה {pin} מושכת את זרם הזליגה שלה I_I מהספק, וב-{supply} גיליון הנתונים אינו נותן לו חסם (I_I מוגדר רק ב-{iiVcc}). זרם הספק, ולכן גם האם הספק נשאר בתוך מגבלת הזרם שלו, אינו מובטח: המעגל אינו מדומה. הפעילו את הרכיב במתח הזנה שבו I_I מוגדר.',
  'sim.error.logic_input_leakage_uncharacterized':
    '{components}: כניסה {pin} מוחזקת דרך התנגדות, וב-{supply} גיליון הנתונים אינו נותן חסם לזרם הזליגה של הכניסה (I_I מוגדר רק ב-{iiVcc}). המתח על ההתנגדות הזו, ולכן רמת הכניסה, אינם מובטחים: המעגל אינו מדומה. חברו את הכניסה ישירות ל-V_CC או ל-GND (חוט או מתג סגור), או הפעילו את הרכיב במתח הזנה שבו I_I מוגדר.',
  'sim.error.logic_input_not_guaranteed':
    '{components}: כניסה {pin} היא {level} בסימולציה ({voltage}), אבל בתוך החסמים של גיליון הנתונים ({causes}) היא יכולה להגיע ל-{worst}, {cmp} ‏({vccEq}). הרמה אינה מובטחת, ולכן המעגל אינו מדומה. השתמשו בנגד pull קטן יותר או במקור חזק יותר.',
  'sim.error.logic_input_not_guaranteed.mcu_high':
    '{components}: כניסה {pin} מוזנת HIGH מ-{pads}. גיליון הנתונים של ESP32 מבטיח רק V_OH ≥ 2.64 V ‏(0.8 × VDD); עם זה הכניסה יכולה לרדת עד {worst}, מתחת ל-{vih} ‏({vccEq}). רמת HIGH אינה מובטחת, ולכן המעגל אינו מדומה. הזינו את השער במתח שבו ה-ESP32 עומד ב-V_IH שלו (למשל 3.0–3.6 V, ‏V_IH = 2.0 V).',
  'sim.error.logic_input_undefined.mcu_high':
    '{components}: כניסה {pin} נמצאת ב-{voltage}, מוזנת מ-{pads}: יציאה של ESP32 היא לוגיקת 3.3 V, ומובטח בה רק V_OH ≥ 2.64 V. זה בין {vil} ל-{vih} ‏({vccEq}): ה-ESP32 אינו יכול להזין HIGH מובטח לשער הזה במתח הזנה זה, ולכן המעגל אינו מדומה. הזינו את השער במתח שבו ה-ESP32 עומד ב-V_IH שלו (למשל 3.0–3.6 V, ‏V_IH = 2.0 V).',
  'sim.error.logic_bound_not_established':
    '{components}: לא ניתן היה לקבוע את המקרה הגרוע בתוך החסמים של גיליון הנתונים ({reason}), ולכן אף רמה אינה מובטחת והמעגל אינו מדומה.',
  'sim.bound.notEstablished.corner_unsolved':
    'לא ניתן היה לפתור ולאמת את נקודת העבודה של המקרה הגרוע',
  'sim.bound.notEstablished.parallel_outputs':
    'שתי יציאות מזינות את אותה רשת בלי דבר ביניהן; אף גיליון נתונים אינו מאפיין כיצד הן מתחלקות בזרם',
  'sim.bound.notEstablished.supply_mode':
    'בתוך החסמים האלה ספק היה עובר בין מתח קבוע להגבלת הזרם שלו, והמקרה הגרוע על פני מעבר זה אינו נקבע',
  'sim.bound.notEstablished.singular': 'הליניאריזציה של המעגל סינגולרית',
  'sim.bound.notEstablished.not_monotone': 'המקרה הגרוע משתנה עם נקודת העבודה',
  'sim.bound.notEstablished.part_not_bounded': 'לא ניתן היה לחסום את מצב הרכיב הזה',
  'sim.bound.notEstablished.board_not_bounded':
    'חסמי ההבטחה עדיין אינם זמינים לפינים של הלוח הזה לצד רכיב לוגי',
  'sim.bound.notEstablished.part_not_in_solve': 'פין של הרכיב הזה אינו במעגל שנפתר',
  'sim.error.logic_mcu_input_not_guaranteed':
    '{components}: ‏{pin}, כניסה של ESP32, קורא את היציאה הלוגית הזו ב-{voltage} בסימולציה, אבל בתוך החסמים של גיליון הנתונים ({causes}) היא יכולה להיות ב-{worst}, {cmp}. ה-ESP32 לא יקרא HIGH מובטח, ולכן המעגל אינו מדומה. יציאת HIGH של שער מובטחת קרוב לפס ההזנה רק בעומס קל (שורת גיליון הנתונים V_OH ≥ V_CC − 0.1 V עד 100 µA): הקטינו את העומס על היציאה.',
  'sim.error.logic_mcu_input_not_guaranteed.undefined':
    '{components}: ‏{pin}, כניסה של ESP32, קורא את היציאה הלוגית הזו ב-{voltage}, בין {vil} ל-{vih} של ה-ESP32: אין רמה מוגדרת, ולכן המעגל אינו מדומה.',
  'sim.error.logic_mcu_output_uncharacterized':
    '{components}: ‏{pin} מזין כניסה לוגית כשעובר בו {current}, יותר מ-{limit}. גיליון הנתונים של ESP32 מצהיר על V_OH ≥ 0.8 × VDD ו-V_OL ≤ 0.1 × VDD ללא זרם עומס (טבלה 5-3, ‏25 °C; ערכי ההנעה 40 mA / 28 mA טיפוסיים). הסימולטור מסתמך על רמה זו רק עד 100 µA, זרם הבדיקה המקובל לעומס CMOS (הנחה הנדסית, החלטת בעלים S30-L1), ולכן הרמה בעומס הזה אינה מובטחת והמעגל אינו מדומה. השתמשו בנגד pull גדול יותר (33 kΩ ומעלה ב-3.3 V) או בעומס קל יותר.',
  'sim.error.logic_mcu_pull_uncharacterized':
    '{components}: ‏{pin} מחזיק כניסה לוגית דרך נגד ה-pull הפנימי שלו, שגיליון הנתונים של ESP32 נותן רק כערך טיפוסי (45 kΩ, ללא מינימום או מקסימום). הרמה אינה מובטחת, ולכן המעגל אינו מדומה. השתמשו בנגד pull חיצוני.',
  'logic.why.mcuInput':
    'לא מדומה: פין ה-ESP32 שקורא את היציאה הזו לא יקרא רמה מובטחת (ראו את ההודעה למעלה).',
  'logic.why.mcuDrive':
    'לא מדומה: לפין ה-ESP32 שמזין את הכניסה של הרכיב הזה אין כאן רמה מובטחת (ראו את ההודעה למעלה).',
  'logic.why.mcuInput.board':
    'לא מדומה: פין הלוח שקורא את היציאה הזו לא יקרא רמה מובטחת (ראו את ההודעה למעלה).',
  'logic.why.mcuDrive.board':
    'לא מדומה: לפין הלוח שמזין את הכניסה של הרכיב הזה אין כאן רמה מובטחת (ראו את ההודעה למעלה).',
  'sim.error.logic_mcu_input_not_guaranteed.low':
    '{components}: ‏{pin}, כניסה של ESP32, קורא את היציאה הלוגית הזו ב-{voltage} בסימולציה, אבל בתוך החסמים של גיליון הנתונים ({causes}) היא יכולה להיות ב-{worst}, {cmp}. ה-ESP32 לא יקרא LOW מובטח, ולכן המעגל אינו מדומה. יציאת LOW של שער מובטחת קרוב ל-GND רק בעומס קל (שורת גיליון הנתונים V_OL ≤ 0.1 V עד 100 µA): הקטינו את מה שהיציאה סופגת (למשל נגד pull-up גדול יותר) או את מה שבינה לבין הפין.',
  'sim.error.logic_mcu_pull_uncharacterized.reads':
    '{components}: ‏{pin}, כניסה של ESP32 שקוראת את היציאה הלוגית הזו, מפעילה את נגד ה-pull הפנימי שלה. גיליון הנתונים של ESP32 נותן את הנגד הזה רק כערך טיפוסי (45 kΩ, ללא מינימום או מקסימום), ולכן העומס שהוא מטיל על היציאה והרמה שהפין קורא אינם מובטחים: המעגל אינו מדומה. כבו את ה-pull הפנימי (כניסה רגילה).',
  'sim.error.logic_input_undefined.mcu_high.board':
    '{components}: כניסה {pin} נמצאת ב-{voltage}, מוזנת ב-HIGH מ-{pads}, פין של הלוח שגיליון הנתונים מבטיח לו רק {voh}. זה בין {vil} ל-{vih} ‏({vccEq}): הפין אינו יכול להזין HIGH מובטח לשער הזה כאן, ולכן המעגל אינו מדומה. הקטינו את העומס על הפין, או הזינו את השער במתח שבו ה-HIGH המובטח של הפין מגיע ל-V_IH שלו.',
  'sim.error.logic_mcu_input_not_guaranteed.board':
    '{components}: ‏{pin}, כניסה של הלוח, קורא את היציאה הלוגית הזו ב-{voltage} בסימולציה, אבל בתוך החסמים של גיליון הנתונים ({causes}) היא יכולה להיות ב-{worst}, {cmp}. הלוח לא יקרא HIGH מובטח, ולכן המעגל אינו מדומה. יציאת HIGH של שער מובטחת קרוב לפס ההזנה רק בעומס קל (שורת גיליון הנתונים V_OH ≥ V_CC − 0.1 V עד 100 µA): הקטינו את העומס על היציאה.',
  'sim.error.logic_mcu_input_not_guaranteed.undefined.board':
    '{components}: ‏{pin}, כניסה של הלוח, קורא את היציאה הלוגית הזו ב-{voltage}, בין {vil} ל-{vih} של הלוח: אין רמה מוגדרת, ולכן המעגל אינו מדומה.',
  'sim.error.logic_mcu_input_not_guaranteed.low.board':
    '{components}: ‏{pin}, כניסה של הלוח, קורא את היציאה הלוגית הזו ב-{voltage} בסימולציה, אבל בתוך החסמים של גיליון הנתונים ({causes}) היא יכולה להיות ב-{worst}, {cmp}. הלוח לא יקרא LOW מובטח, ולכן המעגל אינו מדומה. יציאת LOW של שער מובטחת קרוב ל-GND רק בעומס קל (שורת גיליון הנתונים V_OL ≤ 0.1 V עד 100 µA): הקטינו את מה שהיציאה סופגת (למשל נגד pull-up גדול יותר) או את מה שבינה לבין הפין.',
  'sim.error.logic_mcu_output_uncharacterized.board':
    '{components}: ‏{pin} מזין כניסה לוגית כשעובר בו {current}, יותר מ-{limit}. גיליון הנתונים של הלוח מבטיח את רמות היציאה שלו (V_OH, ‏V_OL) בזרם הבדיקה שלו; ליד רכיב לוגי הסימולטור מסתמך עליהן רק עד 100 µA, זרם הבדיקה המקובל לעומס CMOS (הנחה הנדסית שמרנית, החלטת בעלים S30-L1, שחלה על כל הלוחות), ולכן הרמה בעומס הזה אינה מובטחת והמעגל אינו מדומה. השתמשו בנגד pull גדול יותר או בעומס קל יותר.',
  'sim.error.logic_mcu_pull_uncharacterized.board':
    '{components}: ‏{pin} מחזיק כניסה לוגית דרך נגד ה-pull הפנימי שלו. הסימולטור עדיין אינו משתמש בטווח מובטח לנגד ה-pull הפנימי של הלוח הזה בבדיקות הלוגיות, ולכן הרמה אינה מובטחת והמעגל אינו מדומה. השתמשו בנגד pull חיצוני.',
  'sim.error.logic_mcu_pull_uncharacterized.reads.board':
    '{components}: ‏{pin}, כניסה של הלוח שקוראת את היציאה הלוגית הזו, מפעילה את נגד ה-pull הפנימי שלה. הסימולטור עדיין אינו משתמש בטווח מובטח לנגד ה-pull הפנימי של הלוח הזה בבדיקות הלוגיות, ולכן העומס שהוא מטיל על היציאה והרמה שהפין קורא אינם מובטחים: המעגל אינו מדומה. כבו את ה-pull הפנימי (כניסה רגילה).',
  'sim.error.logic_output_uncharacterized.forced':
    '{components}: יציאה {pin} הייתה נמשכת {forced} מעבר לפס ההזנה שלה (מעל V_CC במצב HIGH, או מתחת ל-GND במצב LOW; זהו העודף כשהיציאה ממודלת כחוסמת, לא מתח שהרכיב האמיתי מגיע אליו). גיליון הנתונים אינו מאפיין זרם הנכנס ליציאה במצב HIGH (או יוצא מיציאה במצב LOW) והסימולטור אינו ממציא אותו, ולכן המעגל אינו מדומה. הסירו את מה שמושך את היציאה מעבר לפס — מקור אחר, או נגד למתח גבוה (נמוך) יותר.',
  'sim.error.logic_output_uncharacterized.reverse':
    '{components}: בתוך החסמים של גיליון הנתונים ({causes}), יציאה {pin} הייתה נושאת {current} בכיוון ההפוך — לתוך יציאה במצב HIGH או מתוך יציאה במצב LOW, למשל ממקור אחר שמחובר אליה. גיליון הנתונים אינו מאפיין זרם יציאה בכיוון הזה, ולכן המעגל אינו מדומה. לעולם אין לחבר יציאה למקור הזנה אחר (גיליון הנתונים §8.2.1.3).',
  'sim.bound.cause.leakage': 'זרם זליגה בכניסה I_I',
  'sim.bound.cause.supply_current': 'זרם הזנה במנוחה I_CC',
  'sim.bound.cause.esp32_voh': 'V_OH של ESP32 ≥ 2.64 V',
  'sim.bound.cause.esp32_vol': 'V_OL של ESP32 ≤ 0.33 V',
  'sim.bound.cause.mcu_voh': 'V_OH המובטח של פין הלוח (מינימום לפי דף הנתונים)',
  'sim.bound.cause.mcu_vol': 'V_OL המובטח של פין הלוח (מקסימום לפי דף הנתונים)',
  'sim.bound.cause.output_guarantee': 'יציאת שער בכל מקום בין הרמה המובטחת שלה לפס ההזנה שלה',
  'sim.bound.cmp.high': 'מתחת ל-{th}',
  'sim.bound.cmp.low': 'מעל {th}',
  'logic.why.notGuaranteed':
    '{v} בסימולציה, אבל בתוך החסמים של גיליון הנתונים ({causes}) יכול להגיע ל-{worst}: הרמה אינה מובטחת. הסימולציה נדחית.',
  'logic.why.leakageUncharacterized':
    'מוחזקת דרך התנגדות, וגיליון הנתונים אינו נותן חסם לזליגת הכניסה ב-{vcc}: הרמה אינה מובטחת. הסימולציה נדחית.',
  'logic.why.supplyNotGuaranteed':
    'לא מדומה: מתח ההזנה של הרכיב אינו מובטח בתוך החסמים של גיליון הנתונים (ראו את ההודעה למעלה).',
  'logic.why.outBoundHigh':
    'מובטח: {cmp} עד {a} (נקודת בדיקה בגיליון הנתונים). המתח המוצג הוא ערך המודל בין הנקודות המובטחות, לא הבטחה.',
  'logic.why.outBoundLow':
    'מובטח: {cmp} עד {a} (נקודת בדיקה בגיליון הנתונים). המתח המוצג הוא ערך המודל בין הנקודות המובטחות, לא הבטחה.',
  'logic.inspect.level.notGuaranteed': 'לא מובטח',
  'limitation.logic_guarantee_bounds':
    'כל רמה נבדקת שוב בתוך החסמים של גיליון הנתונים: זליגת הכניסה (‏±5 µA), זרם ההזנה במנוחה (‏I_CC ≤ 10 µA כשהכניסות במתחי הבדיקה של הגיליון; כש-V_CC ב-3.0–5.5 V וכל כניסה בטווח 0.6 V מ-GND או מ-V_CC, ‏I_CC ועוד 500 µA לכל כניסה כזו משורת ΔI_CC — הנחה הנדסית, החלטת בעלים S29-D1), רמות V_OH ≥ 2.64 V / V_OL ≤ 0.33 V המובטחות של פין ESP32, ורמת היציאה המובטחת של שער מזין. רמה שאינה מובטחת, או שתלויה בזרם ללא חסם בגיליון, דוחה את ההרצה.',
  'limitation.logic_power':
    'הספק הפיזור אינו מדומה ואינו נבדק; ערכי ‎±50 mA ליציאה ו-‎±100 mA לפיני ההזנה הם דירוגי מאמץ מרביים מוחלטים (מסומנים, ולעולם אינם משמשים כמגבלת עומס). זרם ההזנה בזמן מיתוג (דינמי) אינו מדומה: DC בלבד.',
  'limitation.logic_package_guarantee_bounds':
    'כל רמה נבדקת שוב בתוך החסמים של גיליון הנתונים. גיליון נתונים זה מגדיר את זליגת הכניסה (‎±5 µA) ואת זרם ההזנה במנוחה (10 µA) רק ב-V_CC = 3.6 V: בכל מתח הזנה אחר כניסה שמוחזקת דרך התנגדות (נגד pull, פין ESP32, יציאה של שער אחר) נדחית, כי לשגיאת המתח שלה אין חסם.',
  // L2: בדיקת מצב לוגי / טבלת אמת.
  'logic.inspect.title': 'לוגיקה: טבלת אמת ומצב הפינים',
  'logic.inspect.thresholds':
    '{part} ב-{supply}: ‏HIGH מ-{vih} ומעלה, ‏LOW עד {vil} (גיליון הנתונים; היכן ששתי שורות נפגשות, המחמירה). ביניהם: לא מוגדר.',
  'logic.inspect.noRow': '{part}: אין בגיליון הנתונים ספי כניסה במתח הזנה זה.',
  'logic.inspect.pin': 'פין',
  'logic.inspect.level': 'רמה לוגית',
  'logic.inspect.voltage': 'מתח מדומה (ביחס לפין GND)',
  'logic.inspect.level.high': 'HIGH',
  'logic.inspect.level.low': 'LOW',
  'logic.inspect.level.off': 'כבוי (ללא הזנה)',
  'logic.inspect.level.undefined': 'לא מוגדר (בין V_IL ל-V_IH)',
  'logic.inspect.level.unknown': 'לא ידוע (X)',
  'logic.inspect.truthTable': 'טבלת אמת ({fn})',
  'logic.inspect.gatesHere': 'שערים במצב זה',
  'logic.inspect.note':
    'הרמות והמתחים הם של הסימולציה, נמדדים ביחס לפין ה-GND של הרכיב עצמו. השורה המודגשת היא של השער הנבחר. כניסה מחוץ לתחומים המוגדרים דוחה את ההרצה; היא לעולם אינה מוצגת כרמה.',
  'logic.controls.hold': '{id} ב-{pin}: החזיקו כדי ללחוץ',
  'logic.controls.toggleOpen': '{id} ב-{pin}: פתוח (לחצו לסגירה)',
  'logic.controls.toggleClosed': '{id} ב-{pin}: סגור (לחצו לפתיחה)',
  'logic.controls.mcu': '{pin}: מוזנת מה-ESP32 ‏({gpio}) לפי הקושחה.',
  'logic.controls.mcu.board': '{pin}: מוזנת מפין {gpio} של הלוח לפי התוכנית.',
  'logic.controls.heading': 'הפעלת הכניסות',
  'logic.why.idle': 'הפעילו את הסימולציה כדי לראות את הרמה והמתח של הפין הזה.',
  'logic.why.waiting': 'ממתין לנקודת העבודה הראשונה.',
  'logic.why.refusedElsewhere': 'לא מדומה: ההרצה נדחתה (ראו את ההודעה למעלה).',
  'logic.why.supplyUndriven':
    'לא מדומה: פין ה-{pin} של הרכיב מוזן רק דרך צומת או קבל, ולכן ההזנה שלו אינה מוגדרת.',
  'logic.why.outputUncharacterized':
    'העומס דורש יותר מזרם היציאה המובטח ({limit}, ‏{vcc}), או דוחף את היציאה מעבר לפס ההזנה: אין אופיין, ולכן הסימולציה נדחית.',
  'logic.why.outOfRange':
    '{v}: מחוץ לתחום הכניסה המומלץ 0–5.5 V, שבו גיליון הנתונים אינו מפרט את הרכיב. הסימולציה נדחית.',
  'logic.why.floatingPads':
    'דבר אינו מזין את הכניסה הזו: המקור האפשרי היחיד ברשת שלה (ישירות או דרך נגדים) הוא {pads}, פין של ESP32 במצב כניסה (עכבה גבוהה). הסימולציה נדחית. הוסיפו נגד pull-down או pull-up ‏(10 kΩ).',
  'logic.why.floatingPadsMany':
    'דבר אינו מזין את הכניסה הזו: המקורות האפשריים היחידים ברשת שלה (ישירות או דרך נגדים) הם {pads}, פינים של ESP32 במצב כניסה (עכבה גבוהה). הסימולציה נדחית. הוסיפו נגד pull-down או pull-up ‏(10 kΩ).',
  'logic.why.floatingPads.board':
    'דבר אינו מזין את הכניסה הזו: המקור האפשרי היחיד ברשת שלה (ישירות או דרך נגדים) הוא {pads}, פין של הלוח במצב כניסה (עכבה גבוהה). הסימולציה נדחית. הוסיפו נגד pull-down או pull-up ‏(10 kΩ).',
  'logic.why.floatingPadsMany.board':
    'דבר אינו מזין את הכניסה הזו: המקורות האפשריים היחידים ברשת שלה (ישירות או דרך נגדים) הם {pads}, פינים של הלוח במצב כניסה (עכבה גבוהה). הסימולציה נדחית. הוסיפו נגד pull-down או pull-up ‏(10 kΩ).',
  'logic.why.floating':
    'דבר אינו מזין את הכניסה הזו: שום מסלול נגדי או מקור אינו מגיע אליה (לא מחוברת, או רק דרך נורית LED, דיודה, צומת של טרנזיסטור, זמזם או קבל, שאינם קובעים רמה). לכניסת CMOS צפה אין רמה מוגדרת, ולכן הסימולציה נדחית.',
  'logic.why.undefined':
    '{v}: בין {vil} ל-{vih} ‏({vcc}). גיליון הנתונים אינו נותן שם רמה, ולכן הסימולציה נדחית.',
  'logic.why.unknown': 'רמה לא מוגדרת מגיעה לפין הזה: לא מוצגים רמה ומתח.',
  'logic.why.off': '‏V_CC הוא 0 V: היציאות מנותקות (I_off).',
  'logic.why.offInput':
    'הרכיב ללא הזנה (V_CC = 0 V): לכניסות שלו אין ספים בגיליון הנתונים, ולכן לא ניתנת רמה; המתח המוצג הוא המתח שחושב.',
  'logic.why.out': '{fn} של הכניסות ({ins}) = {out}, לפי טבלת הפונקציה בגיליון הנתונים.',
  'logic.why.inLow': '{cmp} ‏({vcc}): ‏LOW.',
  'logic.why.inHigh': '{cmp} ‏({vcc}): ‏HIGH.',
  'logic.inspect.level.idle': '—',
  'logic.inspect.level.notSimulated': 'לא מדומה',
  'logic.inspect.level.unsupported': 'לא מאופיין',
  'logic.inspect.level.outOfRange': 'מחוץ ל-0–5.5 V',
  'logic.inspect.level.floating': 'צפה (לא מוזנת)',
  'logic.inspect.noteIdle':
    'עדיין לא מדומה: זו טבלת הפונקציה מגיליון הנתונים. מתחים ורמות מוצגים בזמן שהסימולציה רצה.',
  'logic.inspect.rowsCaption':
    'ספי הכניסה מגיליון הנתונים לפי מתח ההזנה (V_CC). בין השורות הסימולטור דוחה במקום להמציא סף.',
  'logic.inspect.noRowOff': 'אין שורה: הרכיב ללא הזנה (V_CC = 0 V), והיציאה שלו כבויה.',
  'logic.inspect.noRowInvalid':
    'אין שורה: לכניסה אין רמה מובטחת (ראו את הפינים למטה). לא מוצגת יציאה.',
  'logic.inspect.noRowNotSimulated': 'אין שורה: המעגל לא דומה (ראו את ההודעה למעלה).',
  'logic.inspect.noRowWaiting': 'עדיין אין שורה: ממתין לנקודת העבודה.',
  'logic.inspect.pinsHeading': 'פינים: רמה לוגית ומתח מדומה',
  'logic.inspect.gateN': 'שער {n}',
  'logic.inspect.gates': 'שערים',
  'logic.inspect.idle':
    '{part}: טבלת הפונקציה וספי הכניסה מגיליון הנתונים. הפעילו את הסימולציה כדי לראות את הרמה והמתח של כל פין.',
  'sim.part.current.red': 'זרם הערוץ האדום',
  'sim.part.current.green': 'זרם הערוץ הירוק',
  'sim.part.current.blue': 'זרם הערוץ הכחול',
  'sim.part.current.coil': 'זרם הסליל',
  'sim.part.current.contact': 'זרם המגע (COM)',
  'sim.part.state.energized': '[[relay]] מופעל',
  'sim.part.state.contact': 'COM מחובר אל',
  'sim.part.state.contact.no': 'NO (פתוח במנוחה)',
  'sim.part.state.contact.nc': 'NC (סגור במנוחה)',
  'sim.part.state.sounding': 'משמיע צליל',
  'sim.part.state.resistance': 'התנגדות בעוצמת האור הנוכחית',
  'component.component.bjt_npn.name': '[[transistor]] NPN',
  'terminal.collector': 'קולקטור (C)',
  'terminal.base': 'בסיס (B)',
  'terminal.emitter': 'אמיטר (E)',
  'model.bjt.fairchild_2n3904': '2N3904 לשימוש כללי (מודל SPICE של Fairchild)',
  'sim.part.current.collector': 'זרם קולקטור',
  'sim.part.current.base': 'זרם בסיס',
  'sim.part.current.emitter': 'זרם אמיטר',
  'sim.part.current.vce': 'קולקטור–אמיטר',
  'sim.part.current.vcb': 'קולקטור–בסיס',
  'sim.part.current.veb': 'אמיטר–בסיס (הפוך)',
  'sim.part.state.region': 'אזור עבודה',
  'sim.part.state.region.cutoff': 'קטעון',
  'sim.part.state.region.active': 'פעיל קדמי (הגברה)',
  'sim.part.state.region.saturation': 'רוויה (מופעל כמתג)',
  'sim.part.state.region.reverse': 'פעיל הפוך',
  'sim.part.short.collector': 'I_C',
  'sim.part.short.base': 'I_B',
  'sim.part.short.emitter': 'I_E',
  'sim.part.voltage.component.bjt_npn': 'מתח קולקטור–אמיטר (V_CE)',
  'component.sensor.pir_hc_sr501.name': 'חיישן תנועה PIR',
  'terminal.moduleGnd': 'אדמה (GND)',
  'terminal.out': 'יציאה (OUT)',
  'terminal.vcc': 'הזנה (VCC)',
  'param.motion': 'תנועה מול החיישן',
  'model.pir.hc_sr501': 'מודול HC-SR501 (BISS0001, יציאה 3.3 V)',
  'sim.part.current.supply': 'זרם הזנה',
  'sim.part.current.output': 'זרם יציאה',
  'sim.part.state.powered': 'מוזן (הזנה 4.5–20 V)',
  'sim.part.state.output': 'יציאה',
  'sim.part.state.output.high': 'HIGH (זוהתה תנועה)',
  'sim.part.state.output.low': 'LOW',
  'component.display.led_matrix_8x8.name': 'מטריצת LED 8×8',
  'model.led_matrix.oasis_1088as': 'אדומה, נקודות 3 מ"מ, 32 מ"מ (1088AS)',
  'sim.part.state.lit': 'נקודות דולקות',
  'terminal.row1': 'שורה 1 (קתודות)',
  'terminal.row2': 'שורה 2 (קתודות)',
  'terminal.row3': 'שורה 3 (קתודות)',
  'terminal.row4': 'שורה 4 (קתודות)',
  'terminal.row5': 'שורה 5 (קתודות)',
  'terminal.row6': 'שורה 6 (קתודות)',
  'terminal.row7': 'שורה 7 (קתודות)',
  'terminal.row8': 'שורה 8 (קתודות)',
  'terminal.col1': 'עמודה 1 (אנודות)',
  'terminal.col2': 'עמודה 2 (אנודות)',
  'terminal.col3': 'עמודה 3 (אנודות)',
  'terminal.col4': 'עמודה 4 (אנודות)',
  'terminal.col5': 'עמודה 5 (אנודות)',
  'terminal.col6': 'עמודה 6 (אנודות)',
  'terminal.col7': 'עמודה 7 (אנודות)',
  'terminal.col8': 'עמודה 8 (אנודות)',
  'component.component.capacitor.name': 'קבל',
  'param.capacitance': 'קיבול',
  'param.ratedVoltage': 'מתח נקוב',
  'sim.part.state.charge': 'מטען אגור (קולון)',
  'sim.part.state.energy': 'אנרגיה אגורה (ג׳אול)',
  // ---- Sprint 12: R2 sensors and the R3 I2C display ----
  'component.sensor.hc_sr04.name': 'חיישן מרחק אולטרסוני',
  'component.sensor.dht22.name': 'חיישן טמפרטורה ולחות',
  'component.display.lcd1602_i2c.name': 'צג LCD תווי 16×2 (I2C)',
  'terminal.trig': 'כניסת הפעלה (TRIG)',
  'terminal.echo': 'יציאת הד (ECHO)',
  'terminal.vdd': 'הזנה (VDD)',
  'terminal.data': 'נתונים (DATA)',
  'terminal.notConnected': 'לא מחובר (NC)',
  'terminal.sda': 'נתוני I2C (SDA)',
  'terminal.scl': 'שעון I2C (SCL)',
  'param.distance': 'מרחק מהמטרה',
  'param.airTemperature': 'טמפרטורת האוויר',
  'param.temperature': 'טמפרטורה',
  'param.humidity': 'לחות יחסית',
  'param.i2cAddress': 'כתובת I2C',
  'model.ultrasonic.hc_sr04': 'מודול HC-SR04 (5 V, 40 kHz)',
  'model.humidity.am2302': 'חיישן DHT22 / AM2302 (Aosong, 3.3–6 V)',
  'model.lcd.lcd1602_pcf8574': 'HD44780 16×2 עם מתאם I2C (PCF8574)',
  'i2c.0x20': '0x20',
  'i2c.0x21': '0x21',
  'i2c.0x22': '0x22',
  'i2c.0x23': '0x23',
  'i2c.0x24': '0x24',
  'i2c.0x25': '0x25',
  'i2c.0x26': '0x26',
  'i2c.0x27': '0x27',
  'sim.part.state.output.off': 'לא פעילה (ללא הזנה)',
  'sim.part.state.output.released': 'משוחרר (החיישן אינו מושך את הקו)',
  'sim.part.state.sensor.hc_sr04.powered': 'מוזן (הזנה של 4.5 V לפחות)',
  'sim.part.state.sensor.hc_sr04.output': 'יציאת ECHO',
  'sim.part.state.sensor.hc_sr04.output.high': 'HIGH (פולס הד)',
  'sim.part.state.sensor.dht22.powered': 'מוזן (הזנה של 3.3 V לפחות)',
  'sim.part.state.sensor.dht22.output': 'קו DATA (מצד החיישן)',
  'sim.part.state.sensor.dht22.output.low': 'LOW (החיישן מושך את הקו לנמוך)',
  'sim.part.state.display.lcd1602_i2c.powered': 'מוזן',
  'sim.part.state.backlight': 'תאורה אחורית דולקת',
  'sim.part.state.displayOn': 'התצוגה פעילה',
  'sim.part.state.line1': 'שורה 1',
  'sim.part.state.line2': 'שורה 2',
  'lcd.screen': 'תוכן התצוגה, שורה 1: {line1}; שורה 2: {line2}',
  'lcd.blank': 'התצוגה ריקה',
  // ---- Sprint 15 (R4): the SG90 servo and PWM (LEDC) outputs ----
  'component.component.servo_sg90.name': 'מנוע סרוו SG90',
  'terminal.servoSignal': 'אות בקרה (PWM)',
  'model.servo.sg90': 'TowerPro SG90',
  'sim.results.notModelled': 'לא ממודל',
  'sim.part.state.component.servo_sg90.powered': 'מוזן (הזנה של 4.8–6.0 V)',
  'sim.part.state.angleDeg': 'זווית הציר',
  'sim.part.state.commandedDeg': 'זווית מבוקשת',
  'sim.part.state.signal': 'אות הבקרה',
  'sim.part.state.signal.none': 'אין פולסים',
  'sim.part.state.signal.pulses': 'פולסי סרוו',
  'sim.part.state.signal.static': 'רמה קבועה (ללא פולסים)',
  'sim.part.state.signal.undefined': 'לא רמה לוגית תקינה (אין פולס תקין)',
  'sim.part.state.pulseUs': 'רוחב הפולס האחרון',
  'sim.results.outsideModel.component.servo_sg90':
    'ההזנה מחוץ לטווח הממודל של 4.8–6.0 V: הסרוו מוצג כנשאר במקומו; סרוו אמיתי עשוי להתנהג אחרת.',
  'sim.results.servoCurrentExcluded':
    'אינו כולל את הזרם ש־{components} צורך: זרם ההזנה של סרוו SG90 לא ממודל.',
  'sim.results.pwmAverage': '{label}, ממוצע (PWM)',
  'sim.results.pwmPeak': '{label}, שיא (PWM)',
  'sim.results.pwmNote':
    'מונע ב־PWM: הערכים שלמעלה הם ממוצעים בזמן לאורך צורת הגל; בדיקת הדירוגים משתמשת בזרם השיא.',
  'sim.results.pwmPower': 'לא מוצג תחת PWM (מכפלת המתח הממוצע בזרם הממוצע אינה ההספק הממוצע)',
  'unit.hertz.symbol': 'Hz',
  'unit.second.symbol': 's',
  'unit.percent.symbol': '%',
  'unit.degree.symbol': '°',
  'mcu.pwm.wave': 'PWM {frequency} · {duty}',
  'mcu.pwm.zero': 'PWM · מחזור עבודה 0 (רמת היציאה לא אומתה)',
  'mcu.pwm.static': 'PWM · {level} (קבוע)',
  'mcu.pwm.unsupported': 'PWM · לא נתמך',
  'mcu.pwm.levelUnknown': 'המתח לא ידוע',
  'mcu.pwm.average': 'ממוצע {voltage}',
  'mcu.warning.servo_signal_undefined':
    '{component}: אות הבקרה אינו ברמה לוגית תקינה (או שכמה יציאות PWM פועלות עליו); הסרוו אינו מקבל פולס תקין.',
  'sim.time': 't = {time}',
  'sim.timeNote': 'זמן מדומה מאז ההרצה (צעדים של 1 ms). הקבלים מתחילים פרוקים בכל הרצה.',
  'sim.timeBehind': 'רץ לאט יותר מהזמן האמיתי',
  'sim.part.short.red': 'R',
  'sim.part.short.green': 'G',
  'sim.part.short.blue': 'B',
  'rating.row.current': 'זרם: {value} (מקסימום {limit})',
  'rating.row.voltage': 'מתח: {value} (מקסימום {limit})',
  'rating.channel': '{channel} — {row}',

  'unit.ohm.symbol': 'Ω',
  'unit.volt.symbol': 'V',
  'unit.ampere.symbol': 'A',
  'unit.lux.symbol': 'lx',
  'unit.farad.symbol': 'F',
  'unit.metre.symbol': 'm',
  'unit.celsius.symbol': '°C',
  'unit.percent_rh.symbol': '%RH',

  'sim.run': 'הרצה',
  'sim.stop': 'עצירה',
  'sim.controls': 'סימולציה',
  'sim.status.prefix': 'מצב:',
  'sim.status.stopped': 'עצור',
  'sim.status.starting': 'מתחיל…',
  'sim.status.running': 'רץ',
  'sim.status.failed': 'נכשל',
  'sim.stopToEdit':
    'יש לעצור את הסימולציה כדי לשנות את המעגל. בזמן ריצה מותר להזיז [[components]] ולשנות את הגדרות ספק הכוח.',
  'sim.error.empty_circuit': 'אין עדיין מה לדמות: חברו את ה[[components]] לספק הכוח ול[[ground]].',
  'sim.error.no_ground': 'למעגל אין נקודת ייחוס. הוסיפו [[ground]] וחברו אותה למעגל.',
  'sim.error.floating_circuit':
    'ה[[components]] האלה יוצרים מעגל צף ללא חיבור ל-GND: {components}. חברו אותם למעגל או הסירו אותם.',
  'sim.error.floating_output_off':
    'ה[[components]] האלה מגיעים ל-GND רק דרך {supplies}, שהיציאה שלו כבויה: {components}. הפעילו את היציאה או חברו אותם ל-GND.',
  'sim.error.gpio_input_undefined.unresolved':
    '{pins}: הקושחה קראה את רגיסטר הכניסות של ה-ESP32 כששום דבר לא קבע את הרמה של הפין הזה (הוא לא מחובר, או ששום דבר לא מזין את הרשת שלו). הסימולטור לא יכול היה לדעת מהתוכנית אילו פינים היא קוראת (מספר פין שמחושב בזמן ריצה, או קושחה שלא נותחה), ולכן הוא מתייחס לכל פין כאילו הוא נקרא ועצר את ההרצה במקום לבחור LOW או HIGH. כתבו את מספרי הפינים כמספרים או כקבועים בקוד, ותנו לכל כניסה נגד pull-up או pull-down.',
  'sim.error.gpio_input_undefined.floating':
    '{pins}: התוכנית קראה את כניסת ה-ESP32 הזו כששום דבר לא קבע את הרמה שלה: שום חוט, נגד או מתג סגור לא מחבר אותה לספק, ל-GND או ליציאה פעילה. ‏ESP32 אמיתי קורא שם ערך לא מוגדר, ולכן ההרצה נעצרה בקריאה הזו במקום לבחור LOW או HIGH. נגדי ה-pull הפנימיים של ה-ESP32 אינם מדומים. הוסיפו נגד pull-down או pull-up (למשל ⁦10 kΩ⁩ אל GND או אל ⁦3.3 V⁩) כדי שלפין תהיה רמה בכל פעם שקוראים אותו.',
  'sim.error.gpio_input_undefined.unconnected':
    '{pins}: התוכנית קראה את הפין הזה של ה-ESP32, אבל שום דבר אינו מחובר אליו. ‏ESP32 אמיתי קורא ערך לא מוגדר מכניסה לא מחוברת, ולכן ההרצה נעצרה בקריאה הזו במקום לבחור LOW או HIGH. נגדי ה-pull הפנימיים של ה-ESP32 אינם מדומים. חברו את הפין (עם נגד pull-down או pull-up אם זה לחצן), או הסירו את הקריאה מהתוכנית.',
  'sim.error.gpio_input_undefined.unknown':
    '{pins}: התוכנית קראה את כניסת ה-ESP32 הזו כשהגיעה אליה רמה לוגית לא קבועה (X), ולכן ההרצה נעצרה בקריאה הזו במקום לבחור LOW או HIGH. בדקו את הכניסות הלוגיות המסומנות כלא ידועות (X).',
  'sim.error.gpio_input_undefined.between_thresholds':
    '{pins}: התוכנית קראה את כניסת ה-ESP32 הזו במתח {voltage}, בין {vil} ל-{vih}. גיליון הנתונים של ה-ESP32 אינו מבטיח שם שום קריאה ואינו מגדיר היסטרזיס, ולכן גם הרמה הקודמת אינה נשמרת: ההרצה נעצרה בקריאה הזו במקום לבחור LOW או HIGH. הביאו את הכניסה אל {vil} או מתחת, או אל {vih} או מעל.',
  'sim.error.i2c_clock_exceeded':
    '{components}: התוכנית מפעילה את אפיק ה-I2C בתדר {hz} כשהיא פונה לתצוגה הזו, מהר יותר ממה שכרטיס ה-PCF8574 שלה מדורג לו ({max}, גיליון הנתונים של NXP). מודול אמיתי אינו מובטח לעבוד שם, ולכן ההרצה נעצרה. השתמשו ב-⁦Wire.setClock(100000)⁩ או פחות (ב-MicroPython: ⁦freq=100000⁩ או פחות).',
  'sim.error.sensor_level_undefined':
    '{components}: התגובה של החיישן הייתה מביאה את {pins} למתח {voltage}, בין {vil} ל-{vih}. גיליון הנתונים של המיקרו-בקר אינו מבטיח שום קריאה בין הספים האלה, ולכן הסימולטור אינו יכול למסור לתוכנית את הרמות של התגובה הזו: ההרצה נעצרה לפניה. שנו את מחלק המתח או את החיווט כך שהאות יגיע אל {vil} או מתחת, ואל {vih} או מעל.',
  'sim.error.i2c_read_unsupported':
    '{components}: התוכנית קוראת בית מכרטיס ה-PCF8574 של התצוגה הזו. מה שכרטיס אמיתי מחזיר תלוי בפינים של בקר ה-LCD ובחיווט של הכרטיס עצמו, שאינם מדומים, ולכן ההרצה נעצרה במקום להמציא ערך. התצוגה עובדת לכתיבה; הסירו את הקריאה (⁦Wire.requestFrom⁩).',
  'sim.error.psu_sinking':
    '{components}: ספק זה מכוון למתח קבוע, והמעגל היה דוחף {current} בחזרה אליו — למשל ממקור אחר, מקבל שמתפרק אליו לאחר שהמתח המכוון הונמך, או מזרם זליגה של דיודה או רכיב אחר (גם ננו-אמפרים נחשבים). מודל ספק המעבדה אינו יכול לבלוע זרם (הנחה מפשטת של הסימולטור), ולכן המעגל אינו מדומה. ודאו שדבר אינו מעלה את יציאת הספק מעל המתח המכוון שלו, או הוסיפו עומס קטן על היציאה (למשל נגד) כך שהספק יספק תמיד זרם.',
  'sim.error.psu_shorted':
    '{components}: הדקי היציאה מחוברים זה לזה בחוט (קצר). הסירו את החוט כדי להריץ.',
  'sim.error.psu_parallel.title': 'ספקי כוח במקביל עדיין אינם נתמכים',
  'sim.error.psu_parallel':
    '{supplies} מחוברים ישירות במקביל. הסימולטור אינו יכול עדיין לקבוע חלוקת זרם יחידה בין הספקים.',
  'sim.error.psu_parallel.hint': 'השתמשו בספק אחד, או הפרידו בין היציאות באמצעות רכיבי מעגל.',
  'sim.error.invalid_parameter.not_standard':
    '{components}: {param} הוא {value}, ערך שהרכיב הזה אינו מיוצר בו. הערכים הסטנדרטיים בגיליון הנתונים הם {values}. בחרו אחד מהם בחלונית המאפיינים.',
  'param.notStandard': '{value} (לא ערך סטנדרטי)',
  'sim.error.invalid_parameter': '{components}: לא ניתן לדמות את הערך של „{param}”.',
  'sim.error.unsupported_component': 'עדיין לא ניתן לדמות את {components}.',
  'sim.error.invalid_attachment': 'פין של המיקרו-בקר מחובר להדק שאינו קיים: {components}.',
  'sim.error.singular_circuit':
    'למעגל אין פתרון יחיד, למשל שני ספקים שכופים מתחים שונים על אותה [[net]]. מעורבים: {components}.',
  'sim.error.no_convergence':
    'הפותר לא מצא נקודת עבודה, ולכן לא מוצגים ערכים. מעורבים: {components}.',
  'sim.error.circuit_too_large':
    'המעגל גדול מדי לסימולציה (מגבלה: {limit} נעלמים, במעגל הזה יש {actual}). פשטו אותו ונסו שוב.',
  'sim.error.no_steady_state':
    'למעגל אין מצב יציב: {components} ממשיך להדליק ולכבות את עצמו (ממסר שמנתק את הסליל של עצמו מרטט). סימולציית DC אינה יכולה להציג אחד ממצבי המעבר שלו.',
  'sim.error.mcu_component_unsupported':
    'סימולטור ה־ESP32 עדיין אינו תומך ב־{components}. רכיבים אלה מדומים במעגלים ללא ESP32; לשילובם עם הלוח נדרש עדכון של סביבת הריצה.',
  'sim.error.mcu_component_time_dependent':
    'ההתנהגות של {components} תלויה בזמן, וסימולטור ה־ESP32 אינו מקדם זמן מדומה. הם מדומים רק במעגלים ללא ESP32.',
  'sim.error.internal': 'אירעה שגיאה פנימית בסימולציה. הפרויקט לא נפגע.',
  'sim.error.worker_crashed':
    'הסימולציה נעצרה באופן בלתי צפוי. הפרויקט לא נפגע. לחצו על „הרצה” כדי לנסות שוב.',
  'sim.error.timeout':
    'הסימולציה לא הגיבה בזמן ונעצרה. הפרויקט לא נפגע. לחצו על „הרצה” כדי לנסות שוב.',
  'sim.notConnected': 'לא מחוברים ולכן לא מדומים: {components}',
  'sound.off': 'צליל: כבוי',
  'sound.on': 'צליל: פועל',
  'sound.off.hint': 'השמעת זמזמים פעילים (הצגה בלבד; כבוי כברירת מחדל)',
  'sound.on.hint': 'השתקת הזמזמים',
  'sim.part.yes': 'כן',
  'sim.part.no': 'לא',
  'sim.results.heading': 'תוצאת סימולציה',
  'sim.results.note': 'ערכים מחושבים. הם אינם נשמרים בפרויקט.',
  'sim.results.current': 'זרם',
  'sim.results.voltage': 'מתח על ה[[component]]',
  'sim.results.forwardVoltage': 'מתח קדמי',
  'sim.results.forwardCurrent': 'זרם קדמי',
  'sim.results.outputVoltage': 'מתח יציאה',
  'sim.results.outputCurrent': 'זרם יציאה',
  'sim.results.mode': 'מצב פעולה',
  'sim.results.netVoltage': 'מתח ביחס ל-GND',
  'sim.results.potential': 'פוטנציאל ב{terminal}',
  'sim.results.undefined': 'לא מוגדר',
  'sim.results.notSimulated': 'לא מחובר: לא מדומה.',
  'sim.results.outsideModel':
    'מחוץ לטווח המתועד של מודל ה-LED (‏1–20 mA). הערך נובע מהמודל אך עשוי להיות שונה מרכיב אמיתי.',
  'sim.results.ledLit':
    'בהירות סמל ה-LED היא רמז חזותי הנגזר מהזרם המחושב, לא מדידת אור. תחת PWM היא עוקבת אחר הזרם הממוצע.',
  'sim.mode.cv': 'CV · מתח קבוע',
  'sim.mode.cc': 'CC · הגבלת זרם',
  'sim.mode.off': 'היציאה כבויה',
  'sim.badge.cv': 'CV',
  'sim.badge.cc': 'CC',
  'sim.badge.off': 'כבוי',
  'inspector.stopToChange': 'יש לעצור את הסימולציה כדי לשנות ערך זה.',

  'canvas.hint.probe':
    '[[probe]]: לחצו, או בחרו במקלדת רכיב, פין ({w}) או חוט ({prev} {next}) והקישו {enter}. {esc} לסיום.',
  'probe.kb.added': 'נוספה [[probe]]: {probe}',
  'probe.kb.exists': 'נקודת המדידה {probe} כבר מוצבת',
  'probe.kb.noNet': 'לא נוספה [[probe]]: לחוט הזה אין קצה בפין שממנו אפשר לקרוא את ה-net.',
  'probe.kb.off': 'כלי נקודת המדידה כבוי',
  'probe.kb.pins':
    '{component}: {count} פינים, כעת על {pin}. מקשי החצים עוברים בין הפינים, Enter או רווח מודדים מתח, Escape יוצא מהפינים.',
  'probe.tool': '[[probe]]',
  'probe.voltageLabel': 'V({point}) = {value}',
  'probe.currentLabel': 'I({point}) = {value}',
  'probe.noValue': '—',
  'probes.heading': 'נקודות מדידה',
  'probes.empty': 'אין נקודות מדידה. השתמשו בכלי נקודת המדידה במשטח השרטוט כדי להצמיד מתח או זרם.',
  'probes.remove': 'הסרת נקודת המדידה {point}',
  'probes.clear': 'הסרת כל נקודות המדידה',
  'probes.note': 'נקודות מדידה רק קוראות ערכים מחושבים. הן אינן מעמיסות על המעגל ואינן משנות אותו.',
  'switch.state.closed': 'סגור',
  'switch.state.open': 'פתוח',
  'switch.state.pressed': 'לחוץ',
  'switch.state.released': 'משוחרר',
  'switch.state.motion': 'יש תנועה',
  'switch.state.noMotion': 'אין תנועה',
  'switch.button.hint':
    'בזמן ריצה, החזיקו את ה[[pushButton]] במשטח השרטוט, או החזיקו רווח או Enter כשהוא בפוקוס. מצב הלחיצה לעולם אינו נשמר.',
  'switch.toggle.hint':
    'לחצו על הידית במשטח השרטוט, או הקישו רווח או Enter כשה[[toggleSwitch]] בפוקוס. המצב נשמר עם הפרויקט.',
  'psu.panel.title': 'ספק כוח מעבדתי',
  'psu.measured': 'יציאה (נמדדת)',
  'psu.settings': 'הגדרות',
  'psu.voltage': 'מתח',
  'psu.current': 'זרם',
  'psu.notRunning': 'לא פועל',
  'psu.currentAverage': 'ממוצע (PWM)',
  'psu.ccNote': 'הגבלת זרם היא התנהגות תקינה של ספק, לא תקלה.',
  'checks.heading': 'בדיקות מעגל',
  'checks.none': 'לא נמצאו בעיות.',
  'checks.not_connected': 'לא מחוברים ולא ידומו: {components}.',
  'checks.partially_wired': '{component}: {terminals} לא מחובר.',
  'checks.wire_over_terminal':
    'חוט עובר מעל {component} {terminal} בלי להתחבר אליו. חוטים מתחברים רק בהדקים ובנקודות צומת.',
  'checks.terminals_touching':
    '{component} {terminal} נוגע ב-{other} {otherTerminal} אבל אינו מחובר אליו. הזיזו אחד הרכיבים והחזירו אותו כדי לחבר, או ציירו חוט.',
  'checks.floating_island': 'אין מסלול ל-GND: {components}.',
  'checks.no_ground': 'למעגל אין GND. הוסיפו [[ground]] וחברו אותה למעגל.',
  'checks.supply_pins_shorted':
    '{component}: ‏V_CC ו-GND מחוברים לאותה רשת, ולכן מתח ההזנה שלו תמיד 0 V: הוא לעולם לא יקבל הזנה. חברו את GND להדק ה-− של הספק (או ל-GND).',
  'checks.psu_no_load':
    '{component}: שום רכיב אינו מחובר בין + ל-−, ולכן הוא אינו מספק זרם לאף רכיב. חברו את מסלול החזרה של המעגל (למשל GND של רכיב) להדק ה-−.',
  'checks.gpio_input_floating':
    '{component} {terminal}: התוכנית קוראת את הפין הזה ככניסה, אבל כאשר {switches} פתוח שום דבר אינו מקבע את הרמה שלו (אין נגד pull-up או pull-down). ‏ESP32 אמיתי קורא אז רמה לא מוגדרת, ולכן ההרצה נעצרת אם התוכנית קוראת אותו אז. הוסיפו נגד (למשל ⁦10 kΩ⁩) מהפין אל GND או אל ⁦3.3 V⁩.',
  'checks.gpio_input_floating_always':
    '{component} {terminal}: התוכנית קוראת את הפין הזה ככניסה, אבל שום דבר אינו מקבע את הרמה שלו (אין נגד pull-up או pull-down). ‏ESP32 אמיתי קורא אז רמה לא מוגדרת, ולכן ההרצה נעצרת כשהתוכנית קוראת אותו. הוסיפו נגד (למשל ⁦10 kΩ⁩) מהפין אל GND או אל ⁦3.3 V⁩.',
  'checks.gpio_input_unconnected':
    '{component} {terminal}: התוכנית קוראת את הפין הזה ככניסה, אבל שום דבר אינו מחובר אליו. ‏ESP32 אמיתי קורא רמה לא מוגדרת מכניסה לא מחוברת, ולכן ההרצה נעצרת כשהתוכנית קוראת אותו. חברו את הפין, או הסירו את הקריאה מהתוכנית.',
  'checks.psu_shorted_by_wire': '{component}: הדקי היציאה מחוברים זה לזה בחוט.',
  'history.undo': 'ביטול',
  'history.redo': 'ביצוע מחדש',
  'sim.results.contact': 'מגע',
  'inspector.environment': 'סביבה מדומה',
  'inspector.environmentNote':
    'מה שהרכיב חש סביבו. בקרת סימולציה, לא תכונה של הרכיב; ניתן לשנותה גם בזמן ריצה.',
  'inspector.heading': 'מאפיינים',
  'inspector.empty': 'לא נבחר דבר. בחרו רכיב כדי לראות ולערוך את מאפייניו.',
  'inspector.multi': '{count} פריטים נבחרו',
  'inspector.reference': 'מזהה',
  'inspector.type': 'סוג',
  'inspector.rotate': 'סיבוב 90°',
  'inspector.delete': 'מחיקה',
  'inspector.wire': 'חוט',
  'inspector.junction': '[[junction]]',
  'inspector.wireRoute': 'מסלול',
  'wireRoute.auto': 'אוטומטי: עוקב אחרי הרכיבים כשהם זזים',
  'wireRoute.manual': 'ידני: הכיפופים שלך נשמרים',
  'wireRoute.makeAuto': 'נתב אוטומטית',
  'inspector.wireColor': 'צבע חוט',
  'wireColor.auto': 'אוטומטי',
  'wireColor.autoIs': 'אוטומטי ({color})',
  'wireColor.red': 'אדום',
  'wireColor.black': 'שחור',
  'wireColor.orange': 'כתום',
  'wireColor.blue': 'כחול',
  'wireColor.green': 'ירוק',
  'wireColor.purple': 'סגול',
  'wireColor.yellow': 'צהוב',
  'wireColor.teal': 'טורקיז',
  'wireColor.brown': 'חום',
  'inspector.net': '[[net]]',
  'inspector.range': 'טווח מותר: {min} עד {max}',
  'move.title': 'הזזה (צעד רשת אחד)',
  'move.left': 'הזזת {id} שמאלה',
  'move.right': 'הזזת {id} ימינה',
  'move.up': 'הזזת {id} למעלה',
  'move.down': 'הזזת {id} למטה',
  'move.done.left': '{id} הוזז שמאלה',
  'move.done.right': '{id} הוזז ימינה',
  'move.done.up': '{id} הוזז למעלה',
  'move.done.down': '{id} הוזז למטה',
  'move.refused': '{id} לא הוזז',
  'move.group.left': 'הזזת {count} הפריטים שנבחרו שמאלה',
  'move.group.right': 'הזזת {count} הפריטים שנבחרו ימינה',
  'move.group.up': 'הזזת {count} הפריטים שנבחרו למעלה',
  'move.group.down': 'הזזת {count} הפריטים שנבחרו למטה',
  'move.group.done.left': '{count} פריטים הוזזו שמאלה',
  'move.group.done.right': '{count} פריטים הוזזו ימינה',
  'move.group.done.up': '{count} פריטים הוזזו למעלה',
  'move.group.done.down': '{count} פריטים הוזזו למטה',
  'move.group.refused': 'הפריטים שנבחרו לא הוזזו',
  'move.group.unchanged':
    'לחוטים שנבחרו אין כיפופים משלהם להזזה. בחרו גם את הרכיבים או הצמתים שלהם.',
  'move.group.partial.left': 'חלק מהפריטים שנבחרו הוזזו שמאלה',
  'move.group.partial.right': 'חלק מהפריטים שנבחרו הוזזו ימינה',
  'move.group.partial.up': 'חלק מהפריטים שנבחרו הוזזו למעלה',
  'move.group.partial.down': 'חלק מהפריטים שנבחרו הוזזו למטה',
  'junctions.list.title': 'צמתים',
  'junctions.list.item': 'צומת {id}: חוטים {wires}',
  'junctions.list.wire': '{n}',
  'junctions.list.selected': 'צומת {id} נבחר',
  'junctions.list.name': 'צומת {id}',
  'junctions.removed': 'צומת {id} והחוטים שלו הוסרו',
  'connchange.junctionDissolved': 'צומת {id} הוסר',
  'segment.title': 'הזזת מקטע (צעד רשת אחד)',
  'segment.choose': 'מקטע',
  'segment.choosePlaceholder': 'בחרו מקטע',
  'segment.stale': 'החוט השתנה. בחרו מקטע לפני ההזזה.',
  'segment.option.horizontal': '{n} מתוך {m}, אופקי',
  'segment.option.vertical': '{n} מתוך {m}, אנכי',
  'segment.move.left': 'הזזת המקטע שמאלה',
  'segment.move.right': 'הזזת המקטע ימינה',
  'segment.move.up': 'הזזת המקטע למעלה',
  'segment.move.down': 'הזזת המקטע למטה',
  'segment.done.left': 'המקטע הוזז שמאלה. כעת מקטע {n} מתוך {m}.',
  'segment.done.right': 'המקטע הוזז ימינה. כעת מקטע {n} מתוך {m}.',
  'segment.done.up': 'המקטע הוזז למעלה. כעת מקטע {n} מתוך {m}.',
  'segment.done.down': 'המקטע הוזז למטה. כעת מקטע {n} מתוך {m}.',
  'segment.refused': 'המקטע לא הוזז',
  'inspector.shortcuts':
    'מקלדת, כשתצוגת המעגל במיקוד: החצים מזיזים, R מסובב, Delete מוחק, Esc מבטל. בלי גרירה: בוחרים רכיב, או צומת ברשימת הצמתים, ומשתמשים בכפתורי ההזזה. כדי לבחור כמה פריטים מפעילים את "בחירה של כמה פריטים": אז Enter על רכיב במיקוד, או כפתור ברשימת החוטים או הצמתים, מוסיף את הפריט לבחירה או מסיר אותו. כפתורי ההזזה מזיזים יחד את הרכיבים והצמתים שנבחרו.',
  'inspector.partRemoved': '{id} הוסר',
  'inspector.selectionRemoved': '{count} פריטים שנבחרו הוסרו',

  'error.parse.empty': 'יש להזין ערך.',
  'error.parse.invalid': 'מספר לא תקין. יש להזין מספר כגון 4.7 ולבחור את היחידה.',
  'error.parse.decimal_comma': 'יש להשתמש בנקודה כמפריד עשרוני, לדוגמה 1.5.',
  'error.parse.wrong_unit': 'היחידה אינה מתאימה למאפיין זה.',
  'error.range': 'הערך חייב להיות בין {min} לבין {max}.',
  'error.edit.same_endpoint': 'חוט אינו יכול להתחיל ולהסתיים באותה נקודה.',
  'error.edit.not_on_wire': 'הנקודה אינה נמצאת על החוט.',
  'error.edit.name_empty': 'שם הפרויקט אינו יכול להיות ריק.',
  'error.edit.generic': 'לא ניתן היה להחיל את השינוי ({code}).',

  'open.error.invalid': 'הפרויקט פגום ולא ניתן לפתוח אותו. שאר הפרויקטים שלכם אינם מושפעים.',
  'open.error.unmigratable': 'הפרויקט שמור בפורמט ישן שלא ניתן להמיר.',
  'open.error.missing': 'הפרויקט כבר אינו קיים בדפדפן זה.',
  'readonly.newer':
    'הפרויקט נשמר בגרסה חדשה יותר של TBI Lab (פורמט {version}). הוא פתוח לקריאה בלבד והשינויים אינם נשמרים.',
  'readonly.unreadable':
    'הפרויקט נשמר בגרסה חדשה יותר של TBI Lab (פורמט {version}) ולא ניתן להציג אותו בגרסה זו.',
  'app.reload': 'טעינה מחדש',
  'library.examples.heading': 'התחלה מדוגמה',
  'library.examples.intro':
    'כל דוגמה נפתחת כפרויקט חדש משלכם. לחצו על „הרצה” כדי לראות תוצאות אמיתיות.',
  'library.examples.open': 'פתיחת הדוגמה',
  'library.examples.openNamed': 'פתיחת הדוגמה: {name}',
  'library.examples.search': 'חיפוש דוגמאות',
  'library.examples.searchHint': 'למשל: נורית, חיישן, ESP32 LCD, LDR',
  'library.examples.categories': 'קטגוריות',
  'library.examples.category.basic': 'מעגלים בסיסיים',
  'library.examples.category.sensors': 'חיישנים',
  'library.examples.category.lighting': 'תאורה ותצוגות',
  'library.examples.category.controllers': 'בקרים ותכנות',
  'library.examples.category.switching': 'מיתוג ובקרה',
  'library.examples.count': 'מוצגות {shown} מתוך {total} דוגמאות',
  'library.examples.empty': 'אין דוגמה מתאימה. נסו פחות מילים או מילים אחרות, או נקו את הסינון.',
  'library.examples.clear': 'ניקוי הסינון',
  'library.import.button': 'ייבוא פרויקט…',
  'library.import.label': 'ייבוא קובץ פרויקט של TBI Lab ‏(.tbilab)',
  'library.actions': 'פעולות עבור {name}',
  'library.open': 'פתיחת {name}',
  'library.rename': 'שינוי שם',
  'library.rename.label': 'שם חדש עבור {name}',
  'library.rename.save': 'שמירה',
  'library.rename.cancel': 'ביטול',
  'library.duplicate': 'שכפול',
  'library.export': 'ייצוא',
  'library.delete': 'מחיקה',
  'library.delete.title': 'למחוק את הפרויקט?',
  'library.delete.body':
    'הפרויקט "{name}" יוסר לצמיתות מדפדפן זה. שאר הפרויקטים שלכם אינם מושפעים. לא ניתן לבטל פעולה זו, לכן ייצאו את הפרויקט קודם אם ייתכן שתצטרכו אותו שוב.',
  'library.delete.confirm': 'מחיקת הפרויקט',
  'library.delete.cancel': 'השארת הפרויקט',
  'library.copyName': '{name} (עותק)',
  'library.copyNameN': '{name} (עותק {n})',
  'library.error.nameTaken': 'כבר קיים פרויקט בשם "{name}". בחרו שם אחר.',
  'library.duplicated': 'נוצר "{name}".',
  'library.deleted': 'נמחק "{name}".',
  'library.error.rename': 'לא ניתן היה לשנות את שם הפרויקט. הוא לא השתנה; נסו שוב.',
  'library.error.duplicate': 'לא ניתן היה ליצור את העותק. הפרויקט המקורי לא השתנה; נסו שוב.',
  'library.error.delete': 'לא ניתן היה למחוק את הפרויקט. הוא עדיין ברשימה, ללא שינוי; נסו שוב.',
  'library.error.create': 'לא ניתן היה ליצור את הפרויקט באחסון של הדפדפן. דבר לא שונה; נסו שוב.',
  'library.error.newer':
    'הפרויקט נשמר בגרסה חדשה יותר של TBI Lab, ולא ניתן לשנות או לייצא אותו בגרסה זו.',
  'storage.error.read':
    'TBI Lab לא הצליח לקרוא את אחסון הפרויקטים של הדפדפן. הפרויקטים שלכם לא שונו. טענו את הדף מחדש כדי לנסות שוב.',
  'storage.error.quota':
    'האחסון של TBI Lab בדפדפן זה מלא, ולכן לא ניתן היה לשמור דבר חדש. הפרויקטים הקיימים שלכם בטוחים. ייצאו או מחקו פרויקטים שאינכם צריכים, ונסו שוב.',
  'save.error.banner':
    'השינויים האחרונים שלכם עדיין לא נשמרו. הם עדיין כאן בעורך. נסו שוב, או ייצאו עותק כדי לשמור עליהם.',
  'save.error.quotaBanner':
    'אחסון הדפדפן מלא, ולכן השינויים האחרונים שלכם עדיין לא נשמרו. הם עדיין כאן בעורך. ייצאו עותק או מחקו פרויקטים שאינכם צריכים, ונסו שוב.',
  'export.button': 'ייצוא',
  'export.title': 'שמירת הפרויקט כקובץ נייד ‏.tbilab',
  'export.error': 'לא ניתן היה ליצור את קובץ הפרויקט. הפרויקט עצמו לא השתנה; נסו שוב.',
  'import.done': 'יובא "{name}".',
  'import.doneCopy':
    '"{name}" יובא כעותק חדש, כי פרויקט עם אותה זהות כבר קיים בדפדפן זה. הפרויקט הקיים לא שונה.',
  'import.doneRenamed': 'יובא בשם "{name}", כי כבר קיים בדפדפן זה פרויקט בשם "{original}".',
  'import.doneCopyRenamed':
    'יובא כעותק חדש בשם "{name}", כי הפרויקט כבר קיים בדפדפן זה. הפרויקט הקיים לא שונה.',
  'import.error.too_large': 'הקובץ גדול מ־⁦2 MB⁩, גדול בהרבה מפרויקט של TBI Lab. דבר לא יובא.',
  'import.error.not_package': 'זה אינו קובץ פרויקט של TBI Lab ‏(.tbilab). דבר לא יובא.',
  'import.error.damaged':
    'קובץ הפרויקט פגום או שונה מחוץ ל־TBI Lab, ולכן אי אפשר לסמוך עליו. דבר לא יובא.',
  'import.error.newer':
    'קובץ הפרויקט נוצר בגרסה חדשה יותר של TBI Lab. עדכנו את TBI Lab כדי לפתוח אותו. דבר לא יובא.',
  'import.error.old': 'קובץ הפרויקט שמור בפורמט ישן שלא ניתן להמיר. דבר לא יובא.',
  'import.error.invalid':
    'קובץ הפרויקט מכיל מעגל ש־TBI Lab אינו יכול לקבל (למשל [[component]] לא מוכר או ערך לא תקין). דבר לא יובא.',
  'import.error.read': 'לא ניתן היה לקרוא את הקובץ. דבר לא יובא.',
  'import.error.storage': 'לא ניתן היה לשמור את הפרויקט באחסון של הדפדפן. דבר לא יובא; נסו שוב.',
  'menu.copyLink': 'העתקת קישור לפרויקט הזה',
  'menu.copyLinkHint':
    'הקישור מכיל את הפרויקט כולו ואת הקוד שלו. אל תכתבו שם מלא אמיתי בפרויקט שמשתפים.',
  'link.confirm.projectTitle': 'לפתוח את הפרויקט המשותף "{name}"?',
  'link.confirm.exampleTitle': 'לפתוח את הדוגמה "{name}"?',
  'link.confirm.projectBody':
    'הקישור הזה מכיל פרויקט שלם. מספר החלקים בו: {count}. הוא יישמר בדפדפן הזה כעותק חדש. שום דבר לא יופעל עד שתלחצו על הפעלה.',
  'link.confirm.exampleBody':
    'הדוגמה תישמר בדפדפן הזה כפרויקט חדש. שום דבר לא יופעל עד שתלחצו על הפעלה.',
  'link.confirm.open': 'פתיחת עותק',
  'link.confirm.cancel': 'ביטול',
  'link.opened': 'נפתח עותק של "{name}". הוא נשמר בדפדפן הזה.',
  'link.unknown': 'הקישור מפנה לדוגמה שאינה קיימת בגרסה הזאת של TBI Lab. לא נפתח דבר.',
  'link.error.damaged': 'הקישור פגום או חתוך, ולכן לא נפתח דבר.',
  'link.error.tooLarge': 'הקישור מכיל יותר ממה שפרויקט קטן יכול להכיל, ולכן לא נפתח דבר.',
  'link.copy.title': 'קישור לפרויקט הזה',
  'link.copy.copied':
    'הקישור הועתק. הוא מכיל את כל הפרויקט ואת הקוד שלו: כל מי שיש לו את הקישור יכול לפתוח עותק.',
  'link.copy.fieldBody':
    'הדפדפן לא אפשר להעתיק, ולכן העתיקו את הקישור בעצמכם (הוא מסומן: לחצו \u2066Ctrl+C\u2069). הוא מכיל את כל הפרויקט ואת הקוד שלו: כל מי שיש לו את הקישור יכול לפתוח עותק.',
  'link.copy.fieldLabel': 'קישור לפרויקט הזה',
  'link.copy.tooLong': 'הפרויקט ארוך מדי לקישור. הורידו את הקובץ במקום, ושתפו אותו.',
  'link.copy.failed': 'לא הצלחנו ליצור את הקישור. נסו שוב, או הורידו את הקובץ במקום, ושתפו אותו.',
  'link.copy.download': 'הורדת הקובץ',
  'link.copy.close': 'סגירה',
  'example.error': 'לא ניתן היה לפתוח את הדוגמה.',
  'example.ohms-law.title': 'חוק אוהם',
  'example.ohms-law.summary':
    'ספק של ⁦5 V⁩ על נגד של ⁦1 kΩ⁩. הריצו וקראו ⁦I = V / R = 5 mA⁩, ואז שנו את ההתנגדות והריצו שוב.',
  'example.voltage-divider.title': 'מחלק מתח',
  'example.voltage-divider.summary':
    'שני נגדים מחלקים ⁦9 V⁩. נקודת האמצע היא ⁦9 V × 20 kΩ / (10 kΩ + 20 kΩ) = 6 V⁩; [[probe]] ב־⁦R2.a⁩ מודדת אותה.',
  'example.pot-divider.title': 'מחלק מתח עם פוטנציומטר',
  'example.pot-divider.summary':
    '[[potentiometer]] של ⁦10 kΩ⁩ על ⁦5 V⁩, קצה A ל־GND וקצה B ל־⁦+5 V⁩: המתח ב[[wiper]] עולה מ־⁦0 V⁩ ל־⁦5 V⁩ ככל שהמיקום עולה, ⁦2.5 V⁩ ב־⁦50 %⁩. הריצו והזיזו את מחוון המיקום: [[probe]] ב[[wiper]] עוקבת.',
  'example.pot-led-dimmer.title': 'עמעם LED עם פוטנציומטר',
  'example.pot-led-dimmer.summary':
    '[[potentiometer]] של ⁦1 kΩ⁩ כנגד משתנה בטור עם ⁦470 Ω⁩ ונורית LED אדומה על ⁦5 V⁩. הגדלת המיקום מקטינה את ההתנגדות בטור והזרם ב־LED עולה, עד ⁦6.5 mA⁩ ב־⁦100 %⁩: מתחת ל־⁦7.07 mA⁩ שזורמים במסלול בהספק המדורג ⁦0.05 W⁩, ולכן הוא נשאר בתנאי הדירוג של גיליון הנתונים בכל מיקום.',
  'example.led-current.title': 'הגבלת זרם לנורית LED',
  'example.led-current.summary':
    'נגד של ⁦220 Ω⁩ קובע את הזרם של נורית LED אדומה מ־⁦5 V⁩. הנורית אינה ליניארית: היא מתייצבת סביב ⁦2 V⁩ ובערך ⁦14 mA⁩.',
  'example.rgb-mixer.title': 'נורית RGB: ערבוב צבע בעזרת זרמים',
  'example.rgb-mixer.summary':
    'נורית RGB עם קתודה משותפת, כל ערוץ דרך מתג ונגד משלו. הפכו את המתגים בזמן ריצה: הצבע הוא שילוב הזרמים שהמעגל מספק.',
  'example.light-sensor.title': 'חיישן אור: מחלק מתח עם נגד תלוי אור',
  'example.light-sensor.summary':
    'נגד תלוי אור GL5528 מעל נגד 10 kΩ מספק 9 V. שנו באינספקטור את האור המדומה על התא וצפו במתח המחלק משתנה בהתאם.',
  'example.relay-load.title': 'ממסר: זרם קטן מפעיל עומס נפרד',
  'example.relay-load.summary':
    'לחצו על הלחצן כדי להפעיל את סליל הממסר (כ־71 mA). המגעים עוברים מ־NC (זמזם) ל־NO (נורית): הסליל והעומס הם מעגלים נפרדים.',
  'example.night-light.title': 'מנורת לילה: טרנזיסטור שמופעל על ידי אור',
  'example.night-light.summary':
    'מחלק מתח עם נגד תלוי אור מטה טרנזיסטור 2N3904. הנמיכו את האור המדומה על התא: מתח הבסיס עולה, הטרנזיסטור נפתח והנורית בקולקטור נדלקת.',
  'example.pir-alarm.title': 'אזעקת PIR: תנועה מפעילה זמזם',
  'example.pir-alarm.summary':
    'חיישן תנועה HC-SR501 מפעיל טרנזיסטור 2N3904 שמפעיל זמזם. הריצו, ואז לחצו על כיפת החיישן (או סמנו את תיבת התנועה) כדי ליצור תנועה מולו.',
  'example.led-matrix.title': 'מטריצת LED: שורות ועמודות',
  'example.led-matrix.summary':
    'שתי עמודות מוזנות מ־5 V דרך 220 Ω; מתגים מחברים שתי שורות לאדמה. נקודה נדלקת רק במפגש של עמודה מוזנת ושורה מחוברת לאדמה: העיקרון שמאחורי סריקת מטריצה.',
  'example.rc-fade.title': 'תזמון RC: נורית שדועכת',
  'example.rc-fade.summary':
    'קבל של 2200 µF נטען דרך 1 kΩ ומזין נורית. הריצו: הנורית מתבהרת בהדרגה בזמן שהקבל נטען. פתחו את המתג: היא דועכת בזמן שהקבל נפרק. הזמן המדומה נספר מרגע ההרצה.',
  'example.led-colours.title': 'צבעי LED: אותו נגד, זרמים שונים',
  'example.led-colours.summary':
    'נוריות LED אדומה, צהובה וירוקה, כל אחת מ־⁦5 V⁩ דרך ⁦180 Ω⁩. לכל צבע מתח קדמי משלו (בערך ⁦2.0 V⁩ באדומה, ⁦2.4 V⁩ בצהובה ובירוקה), ולכן אותו נגד קובע בערך ⁦16.7 mA⁩ באדומה ו־⁦14.5 mA⁩ באחרות.',
  'example.diode-polarity.title': 'קוטביות דיודה',
  'example.diode-polarity.summary':
    'שני ענפים זהים עם [[diode]] ⁦1N4148⁩. ⁦D1⁩ בממתח קדמי ומוליכה כ־⁦4.3 mA⁩; ⁦D2⁩ הפוכה וחוסמת (ננו־אמפרים בודדים).',
  'example.push-button.title': 'לחצן רגעי',
  'example.push-button.summary':
    'לחצו על „הרצה” ואז החזיקו את ⁦SW1⁩: הנורית דולקת רק כל עוד הלחצן לחוץ. הלחיצה אינה משנה את הפרויקט השמור.',
  'example.cc-mode.title': 'הגבלת זרם (מצב CC)',
  'example.cc-mode.summary':
    '⁦5 V⁩ עם הגבלה של ⁦100 mA⁩: נגד של ⁦100 Ω⁩ צורך ⁦50 mA⁩ (CV). בזמן ההרצה סגרו את ⁦SW1⁩ כדי להוסיף ⁦10 Ω⁩. עומס זה היה דורש ⁦550 mA⁩, ולכן הספק מחזיק ⁦100 mA⁩ והמתח שלו יורד (CC). זו התנהגות רגילה, לא תקלה.',
  'palette.group.sources': 'הזנה וייחוס',
  'palette.group.passive': 'נגדים',
  'palette.group.semiconductors': 'דיודות',
  'palette.unavailable.part_needs_runtime': 'דורש תמיכה של סביבת הריצה שעדיין אינה זמינה ל־ESP32.',
  'palette.unavailable.board_needs_runtime':
    'לא זמין כל עוד בפרויקט יש רכיבים שסביבת הריצה של ESP32 עדיין אינה תומכת בהם.',
  'palette.unavailable.part_time_dependent': 'רכיבים תלויי־זמן מדומים רק במעגלים ללא ESP32.',
  'palette.unavailable.board_time_dependent':
    'לא זמין כל עוד בפרויקט יש רכיבים תלויי־זמן (הם מדומים רק ללא ESP32).',
  'palette.group.sensors': 'חיישנים',
  'palette.group.output': 'צליל, תצוגה ותנועה',
  'palette.group.switches': 'מתגים',
  'inspector.shortcutsHeading': 'קיצורי מקלדת',
  'unit.watt.symbol': 'W',
  'sim.results.power': 'הספק',
  'brand.logoAlt': 'TBI Lab: חושבים, מפיחים חיים ברעיונות, ממציאים',
  'home.subtitle': 'המעגלים מדומים ונשמרים כאן, בדפדפן שלכם. התחילו מדוגמה, או צרו פרויקט משלכם.',
  'app.screen.phone':
    'TBI Lab אינו תומך בטלפונים, בטאבלטים או במסכים קטנים כאלה. השתמשו במחשב עם Chrome או Edge.',
  'app.screen.rotate': 'TBI Lab אינו תומך בטאבלטים. השתמשו במחשב עם Chrome או Edge.',
  'app.screen.narrow':
    'לחוויה הטובה ביותר, השתמשו בחלון ברוחב של 1024 פיקסלים לפחות, או הקטינו את התצוגה.',
  'rating.heading': 'חריגה מדירוגי הרכיב',
  'rating.atRisk': '{component} עלול להינזק',
  'rating.row.forward_current': 'זרם: {value} (מקסימום {limit})',
  'rating.row.reverse_voltage': 'מתח הפוך: {value} (מקסימום {limit})',
  'rating.row.power': 'הספק: {value} (מקסימום {limit})',
  'rating.row.resistance_outside_series':
    'אין דירוג הספק: ערך של {value} אינו מיוצר בסדרה שנבחרה (הטווח שלה מסתיים ב-{limit})',
  'rating.row.gpio_source_current': '{pin} ביציאה HIGH מספק {value} (הנעה טיפוסית {limit})',
  'rating.row.gpio_sink_current': '{pin} ביציאה LOW בולע {value} (הנעה טיפוסית {limit})',
  'rating.row.gpio_contention':
    '{pin} ו־{other} מניעים רמות הפוכות על אותו נט: {value} זורם ביניהם (הנעה טיפוסית {limit})',
  'rating.row.gpio_short_ground':
    '{pin} ביציאה HIGH מחובר ישירות ל־GND: {value} (הנעה טיפוסית {limit})',
  'rating.row.gpio_short_supply':
    '{pin} ביציאה LOW מחובר ישירות ל־+ של ספק: {value} (הנעה טיפוסית {limit})',
  'rating.row.gpio_input_overvoltage':
    '{pin} בכניסה נמצא ב־{value}, מחוץ לטווח הכניסה המוגדר של הפין (גבול {limit}); פיני ESP32 אינם מוגדרים ל־5 V',
  'rating.row.gpio_output_overvoltage':
    '{pin} ביציאה נדחף ל־{value} על ידי המעגל (גבול {limit}); זרם נדחף לתוך מעגל ההנעה של הפין',
  'rating.note': 'הסימולציה ממשיכה להציג את הערכים המחושבים ואינה מדמה נזק לרכיב.',

  // ---- Sprint 6: Classic ESP32 through the R2 Session Host ----
  'component.board.esp32_devkitc_wroom32.name': 'ESP32 DevKitC (ESP32 קלאסי)',
  'component.board.arduino_uno_r3.name': 'Uno (ATmega328P)',
  'unoboard.pinLabel.free': '{component}, {pin} לא מחובר.',
  'unoboard.pinLabel.connectedOne': '{component}, {pin} מחובר לחוט אחד.',
  'unoboard.pinLabel.connected': '{component}, {pin} מחובר ל-{n} חוטים.',
  'unoboard.silk': 'UNO-compatible · ATmega328P',
  'unoboard.pin.digital': 'פין דיגיטלי {n} ({name}), PWM: {pwm}.',
  'unoboard.pin.pwmYes': 'כן (~)',
  'unoboard.pin.pwmNo': 'לא',
  'unoboard.pin.d13': 'פין דיגיטלי 13 (D13), PWM: לא, מדליק גם את נורית ה-LED L שעל הלוח.',
  'unoboard.pin.d0': 'פין דיגיטלי 0 (D0, RX), משמש את Serial.',
  'unoboard.pin.d1': 'פין דיגיטלי 1 (D1, TX), משמש את Serial.',
  'unoboard.pin.analog': 'כניסה אנלוגית {name}.',
  'unoboard.pin.a4': 'כניסה אנלוגית A4, גם נתוני I2C (SDA).',
  'unoboard.pin.a5': 'כניסה אנלוגית A5, גם שעון I2C (SCL).',
  'unoboard.pin.gnd': 'אדמה (GND), הפין שליד D13.',
  'unoboard.pin.unavailable': '{name}, לא מדומה במעבדה הזאת.',
  'unoboard.limits':
    'מצוירים אך לא מדומים במעבדה הזאת: 5V, 3V3, VIN, RESET, AREF, IOREF, SDA, SCL ושני פיני GND נוספים. לאדמה משתמשים בפין GND שליד D13.',
  'param.firmware': 'קושחה',
  'firmware.tbi-gpio-proof.name': 'הבהוב GPIO2/GPIO18, דיווח GPIO5',
  'firmware.tbi-gpio-proof.description':
    'קושחת בדיקה מוכנה מראש: מפעילה את GPIO2 ואת GPIO18 בתבנית חוזרת של 800 ms ומדפיסה את רמת GPIO5 בפלט הטורי.',
  'firmware.tbi-banks.name': 'העתקת כניסות ליציאות (GPIO34→GPIO4, GPIO35→GPIO33)',
  'firmware.tbi-banks.description':
    'קושחת בדיקה מוכנה מראש: מפעילה פעם אחת בעלייה את GPIO4, 16, 25, 27, 32 ו-33, ואז מעתיקה את GPIO34 ל-GPIO4 ואת GPIO35 ל-GPIO33 ומדפיסה כל שינוי.',
  'sim.status.runningMcu': 'רץ · ESP32',
  'sim.status.stopping': 'עוצר…',
  'firmware.program': 'הקוד שלו („בנה קוד” ואז „הרצה”)',
  'sim.error.mcu_no_program': 'ללוח {components} אין קוד להרצה.',
  'sim.error.mcu_build_required': 'נדרשת בנייה: בנו את הקוד של {components} ואז לחצו על „הרצה”.',
  'sim.error.mcu_unsupported_features':
    'הקוד של {components} משתמש ביכולות שהסימולטור אינו מדמה: {features}. ההרצה נחסמה.',
  'program.language': 'שפת תכנות',
  'program.language.arduino-cpp': 'Arduino C++',
  'program.language.micropython': 'MicroPython',
  'program.language.restored':
    'הוחלף ל-{language}. הקוד שלה חזר בדיוק כפי שהשארתם אותו; הקוד ב-{previous} נשמר בפרויקט.',
  'program.language.started':
    'הוחלף ל-{language}. לפרויקט הזה אין גרסת {language} של התוכנית (בדוגמה מובנית: לא אומתה גרסה כזו), ולכן נפתחה תוכנית ההתחלה של {language}. הקוד ב-{previous} נשמר ללא שינוי וחוזר כשמחליפים בחזרה.',
  'program.tab.circuit': 'מעגל',
  'program.tab.code': 'קוד',
  // Sprint 9: generated views of the same circuit.
  'view.tabs': 'תצוגות הפרויקט',
  'view.tab.schematic': 'סכמה',
  // The full product term; the tab shows the short form, its accessible name and tooltip this.
  'view.name.schematic': 'סכמה חשמלית',
  'view.tab.3d': 'תלת־ממד',
  'view.loading': 'טוען…',
  'view.loadFailed': 'לא ניתן לטעון את התצוגה הזו. שאר התצוגות פועלות כרגיל.',
  'schematic.aria':
    'סכמה חשמלית של {name}. מקשי החצים מזיזים את התצוגה, פלוס ומינוס מגדילים ומקטינים, Home מתאים את כל המעגל לתצוגה.',
  'schematic.controls': 'פקדי תצוגת הסכמה החשמלית',
  'view.panLeft': 'הזזת התצוגה שמאלה',
  'view.panRight': 'הזזת התצוגה ימינה',
  'view.panUp': 'הזזת התצוגה למעלה',
  'view.panDown': 'הזזת התצוגה למטה',
  'schematic.note': 'נוצרה מהמעגל. העריכה נעשית בתצוגת המעגל.',
  'view3d.aria': 'תצוגת תלת־ממד של {name}',
  'view3d.parts': 'רכיבים בתצוגה: {list}',
  'view3d.partsGroup': '{name} ({count} יחידות)',
  'view3d.partsMore': 'ועוד {count} סוגי רכיבים',
  'view3d.controls': 'פקדי תצוגת התלת־ממד',
  'version.aria': 'גרסת בנייה {version}: הצגת פרטים',
  'version.product': 'מוצר',
  'version.version': 'גרסה',
  'version.environment': 'סביבה',
  'version.commit': 'Commit',
  'version.builtAt': 'נבנתה',
  'version.runtime': 'מזהה Runtime',
  'version.runtimeUnknown': 'לא מדווח על ידי השרת',
  'version.graphics': 'גרפיקת תלת־ממד',
  'version.tierFull': 'איכות מלאה',
  'version.tierReduced': 'איכות מופחתת',
  'version.noWebgl': 'WebGL אינו זמין',
  'footer.aria': 'מידע על המוצר והבנייה',
  'footer.developedBy': 'פותח על ידי אוהד דוד',
  'footer.rights': 'כל הזכויות שמורות.',
  'footer.supportLabel': 'שליחת דוא״ל לתמיכה: {email}',
  'update.available': 'גרסה חדשה זמינה',
  'update.reload': 'טעינה מחדש',
  'storage.tabOutdated':
    'הלשונית הזו אינה מעודכנת: לשונית אחרת עדכנה את האחסון המקומי. טענו מחדש כדי להמשיך לעבוד. שינויים שנעשו בלשונית הזו מאז עשויים לא להישמר.',
  'storage.reload': 'טעינה מחדש',
  'storage.reloadTab': 'טעינה מחדש של הלשונית',
  'storage.exportReminder': 'הדפדפן עשוי למחוק נתונים מקומיים. ייצאו את הפרויקט כדי לשמור עותק.',
  'storage.exportAction': 'ייצוא הפרויקט',
  'storage.exportDismiss': 'סגירה',
  'update.later': 'אחר כך',
  'update.busySimulation': 'יש לעצור את הסימולציה כדי לטעון מחדש.',
  'update.busyBuild': 'אפשר לטעון מחדש בסיום הבנייה.',
  'update.busySaving': 'השינויים נשמרים…',
  // 3D rendering diagnostics (development readout, opened with #diag3d).
  'view3d.diag.gpu': 'מעבד WebGL',
  'view3d.diag.class': 'גרפיקה',
  'view3d.diag.software': 'תוכנה (ללא GPU)',
  'view3d.diag.hardware': 'GPU חומרתי',
  'view3d.diag.tier': 'רמת איכות',
  'view3d.diag.dpr': 'יחס פיקסלים',
  'view3d.diag.drawCalls': 'קריאות ציור',
  'view3d.diag.triangles': 'משולשים',
  'view3d.diag.materials': 'חומרים',
  'view3d.diag.textures': 'טקסטורות',
  'view3d.diag.geometries': 'גאומטריות',
  'view3d.diag.gpuMemory': 'זיכרון GPU (הערכה)',
  'view3d.diag.frame': 'פריים אחרון (CPU)',
  'view3d.diag.mode': 'מצב תצוגה',
  'view3d.diag.dof': 'עומק שדה',
  'view3d.presets': 'מבטים קבועים',
  // 3D visualization layers (layers.ts): the physical scene plus optional engineering layers.
  'view3d.layers': 'שכבות',
  'view3d.layers.aria': 'שכבות תצוגה',
  'view3d.preset.realistic': 'מציאותית',
  'view3d.preset.engineering': 'הנדסית',
  'view3d.preset.custom': 'מותאמת',
  'view3d.layer.labels': 'תוויות',
  'view3d.layer.grid': 'רשת',
  'view3d.layer.dof': 'עומק שדה',
  'view3d.layers.lens': 'מצלמה',
  'view3d.dof.unavailable': 'דורש מאיץ גרפי (GPU)',
  'view3d.mode': 'מצב תצוגה',
  'view3d.view.top': 'מלמעלה',
  'view3d.view.front': 'חזית',
  'view3d.view.side': 'צד',
  'view3d.view.rear': 'אחור',
  'view3d.reset': 'איפוס המצלמה',
  'view3d.rotateLeft': 'סיבוב שמאלה',
  'view3d.tiltUp': 'מבט מגבוה יותר',
  'view3d.tiltDown': 'מבט מנמוך יותר',
  'view3d.rotateRight': 'סיבוב ימינה',
  'view3d.loading': 'טוען את תצוגת התלת־ממד…',
  'view3d.unavailable':
    'תצוגת התלת־ממד דורשת WebGL, שאינו זמין בדפדפן או במכשיר הזה. תצוגות המעגל, הסכמה החשמלית והקוד פועלות כרגיל.',
  'view3d.loadFailed': 'לא ניתן לטעון את תצוגת התלת־ממד. שאר התצוגות פועלות כרגיל.',
  'view3d.control.toggle': 'מתג {id}, {state}',
  'view3d.control.momentary': 'לחצן {id}, {state}',
  'view3d.control.stopped': 'הפעילו את הסימולציה כדי להפעיל אותו.',
  'view3d.controlsHint':
    'בזמן ריצה: לחיצה על ידית מחליפה את מצב המתג; לחיצה ממושכת על לחצן מחזיקה אותו לחוץ.',
  'view3d.note':
    'הדמיה של המעגל: גרירה או מקשי החצים לסיבוב ולהטיה; גרירה בלחצן הימני, Shift+גרירה או Shift+חצים להזזה; גלילה או + − לזום. העריכה נעשית בתצוגת המעגל.',
  'view3d.overlap':
    'חלק מהרכיבים גדולים בתלת־ממד מהסמל שלהם ועדיין נוגעים זה בזה כאן ({parts}). אפשר להרחיק אותם בתצוגת המעגל.',
  'view3d.routeLimit':
    'חלק מהחוטים לא ניתן היה לפרוש בצורה נקייה בתלת־ממד ({wires}): במקומות אלה הם עלולים להיראות כאילו הם נוגעים בחוט אחר או עוברים דרך רכיב. החיבורים הם בדיוק כפי שהם משורטטים בתצוגת המעגל.',
  'program.editor.hint.indent':
    'בקוד, Tab מזיח שורה. כדי לצאת מהעורך הקישו Esc ואחר כך Tab (גם Shift+Tab יוצא). Ctrl+M גורם ל-Tab להעביר את המיקוד.',
  'program.editor.hint.moves':
    'Tab מעביר את המיקוד אל מחוץ לעורך הקוד (הזחה ב-Tab כבויה). Ctrl+M מחזיר את Tab להזחה.',
  'program.editor.tabMode': 'Tab מעביר מיקוד',
  'program.editor.label': 'קוד המקור ({language}) של {board}',
  'program.position': 'שורה {line}, עמודה {column}',
  'program.size': '{used} מתוך {max}',
  'program.total': '{files} קבצים, {used} מתוך {max}',
  'program.files': 'קובצי התוכנית',
  'program.file.main': 'ראשי',
  'program.file.new': 'קובץ חדש',
  'program.file.rename': 'שינוי שם',
  'program.file.delete': 'מחיקת קובץ',
  'program.file.deleteConfirm': 'למחוק את {file}? אפשר לבטל את הפעולה.',
  'program.file.newLabel': 'שם הקובץ החדש',
  'program.file.renameLabel': 'שם חדש',
  'program.file.create': 'יצירה',
  'program.file.renameApply': 'שינוי שם',
  'program.file.cancel': 'ביטול',
  'program.file.rules.arduino':
    'קובצי Arduino: ‏⁦.ino⁩, ⁦.cpp⁩, ⁦.c⁩, ⁦.h⁩ או ⁦.hpp⁩ בתיקיית ה-sketch, או ⁦.cpp⁩, ⁦.c⁩, ⁦.h⁩ או ⁦.hpp⁩ תחת ⁦src/⁩ (למשל ⁦src/util.cpp⁩). כוללים כותרות משלכם במירכאות: ⁦#include "helpers.h"⁩.',
  'program.file.rules.micropython':
    'מודולי MicroPython: קובצי ⁦.py⁩ ששמם מזהה Python חוקי, בשורש או בתיקיית חבילה שיש בה ⁦__init__.py⁩ (למשל ⁦sensors/__init__.py⁩ ו-⁦sensors/dht.py⁩). מייבאים לפי שם: ⁦import helpers⁩.',
  'program.file.error.empty': 'הזינו שם קובץ.',
  'program.file.error.too_long': 'השם ארוך מדי.',
  'program.file.error.bad_name':
    'השתמשו באותיות לטיניות, ספרות, קו תחתון ומקף, סיומת אחת, ותיקיות מופרדות ב-⁦/⁩; בלי רווחים, בלי נקודה בתחילת השם, בלי ⁦.⁩ או ⁦..⁩.',
  'program.file.error.too_deep': 'אפשר לכל היותר שתי תיקיות.',
  'program.file.error.bad_extension':
    'סביבת התכנות הזו אינה בונה קבצים מסוג זה (או לא בתיקייה זו).',
  'program.file.error.entry': 'זה שם הקובץ הראשי.',
  'program.file.error.reserved':
    'השם הזה שמור: סביבת התכנות משתמשת בו, או (ב-MicroPython) שלמפרש כבר יש מודול בשם הזה (למשל ⁦network⁩, ⁦machine⁩ או ⁦time⁩), והוא היה מיובא במקום הקובץ שלכם.',
  'program.file.error.duplicate':
    'כבר קיים קובץ בשם הזה (שמות שנבדלים רק באותיות גדולות נחשבים זהים).',
  'program.file.error.limit': 'הפרויקט הגיע למגבלת הקבצים או הגודל (16 קבצים, ⁦256 KiB⁩ בסך הכול).',
  'library.heading': 'ספריות מנוהלות',
  'library.none':
    'אין צורך בספרייה. הוסיפו רכיב שיש לו ספרייה מנוהלת (למשל תצוגת LCD1602 I²C) והיא תהיה זמינה כאן, בלי להתקין דבר.',
  'library.issue.unknown_library':
    '{id}: גרסת הספרייה הזו אינה זמינה בשרת הזה. הבנייה מסרבת לה ואינה משתמשת בגרסה אחרת.',
  'library.issue.library_language': '{id}: הספרייה הזו מיועדת לשפת תכנות אחרת.',
  'library.issue.library_profile': '{id}: הספרייה הזו לא אומתה עם כלי הבנייה הזה.',
  'library.issue.library_dependency': '{id}: חסרה ספרייה שהיא תלויה בה.',
  'library.reason.part': 'זמינה כי {parts} זקוק לה.',
  'library.reason.code': 'נשמרת כי הקוד משתמש בה.',
  'library.status.available': 'זמינה (גרסה נעוצה, בלי התקנה)',
  'library.license': 'רישיון {spdx}, {copyright}. מקור:',
  'library.validated': 'אומת בסימולטור:',
  'library.example': 'דוגמת שימוש',
  'library.copy': 'העתקת הדוגמה',
  'library.unpin': 'הסרה מהפרויקט',
  'library.limit.lcd_write_only':
    'כתיבה בלבד: אי אפשר לקרוא בסימולטור את פורט המתאם של ה-LCD ואת הבקר (קריאה עוצרת את ההרצה, בציון שם).',
  'library.limit.lcd_clock':
    'שעון I²C עד ⁦100 kHz⁩ (הדירוג של ה-PCF8574); שעון מהיר יותר עוצר את ההרצה, בציון שם.',
  'build.error.unknown_library':
    'לשירות הבנייה אין את גרסת הספרייה המדויקת הזו, ולכן הבנייה לא בוצעה (הוא לעולם אינו מחליף בגרסה אחרת).',
  'build.button': 'בנה קוד',
  'toolbar.build': 'בנה קוד',
  'toolbar.build.group': 'בניית הקוד',
  'toolbar.build.readOnly': 'הפרויקט לקריאה בלבד: אי אפשר לבנות אותו כאן.',
  'toolbar.build.error': 'הבנייה לא הושלמה',
  'toolbar.build.showProblems': 'הצגת הבעיות',
  'build.phase.required': 'נדרשת בנייה',
  'build.phase.building': 'בונה…',
  'build.phase.queued': 'ממתין לבנייה ({position} לפניך)',
  'build.phase.current': 'נבנה',
  'build.phase.failed': 'הבנייה נכשלה',
  'build.elapsed': '{seconds} שניות',
  'build.stale': 'הקוד השתנה מאז הבנייה האחרונה.',
  // Sprint 13 OS-08: Run is not available during a build or without a current build.
  'run.blocked.building': 'אי אפשר להריץ בזמן שבנייה מתבצעת.',
  'run.blocked.buildRequired':
    'יש לבנות קודם את הקוד של {components}: הוא לא נבנה, או שהשתנה מאז הבנייה האחרונה.',
  'run.blocked.buildFailed': 'הבנייה האחרונה של הקוד של {components} נכשלה. תקנו אותו ובנו מחדש.',
  'build.olderRunning':
    'בנייה של גרסה קודמת של הקוד הזה עדיין מתבצעת. בנו את הגרסה הנוכחית כשהיא תסתיים.',
  // Sprint 13 OS-04: component bodies may not overlap (Circuit view and its 3D view).
  'edit.overlap.circuit': '{a} יחפוף את {b}. מקמו אותו במקום שבו הרכיבים אינם מכסים זה את זה.',
  'edit.overlap.3d':
    '{a} יחפוף את {b} בגודלם האמיתי (כפי שתצוגת התלת־ממד מציגה אותם). השאירו יותר מקום ביניהם.',
  'edit.overlap.both': '{a} יחפוף את {b}. מקמו אותו במקום שבו הרכיבים אינם מכסים זה את זה.',
  // Sprint 13 Task D: the project changed or was deleted in another tab or window.
  'save.error.conflictBanner':
    'הפרויקט שונה או נמחק בלשונית או בחלון אחרים, ולכן השינויים כאן לא נשמרו. כדי לשמור אותם, ייצאו עכשיו; לאחר מכן טענו מחדש כדי להמשיך עם הגרסה השמורה.',
  'save.reload': 'טעינה מחדש',
  'auth.expired': 'תוקף ההתחברות פג. הפרויקטים שלך שמורים בדפדפן הזה. יש להתחבר מחדש כדי להמשיך.',
  'auth.signInAgain': 'התחברות מחדש',
  // Sprint 13 Task D: wire routes adjusted when a project opened (layout only).
  'open.routesAdjusted':
    'חלק מנתיבי החוטים שורטטו מחדש כדי שלא יעברו מעל פינים, צגים או קווי המתאר של רכיבים. החיבורים לא השתנו. ביטול הפעולה האחרונה מחזיר את הנתיבים הקודמים.',
  // Sprint 13 a11y: the slider's own accessible name (distinct from its value field).
  'valueControl.slider': '{label}, מחוון',
  'valueControl.unit': '{label}, יחידה',
  'build.blockedRunning': 'אפשר לבנות אחרי עצירה. הסשן שרץ ממשיך עם הקושחה שאיתה התחיל.',
  'build.unavailable': 'שירות הבנייה אינו זמין כאן.',
  // ---- Phase 8 S2: the free version without sign-in ----
  'anon.note.label': 'הגרסה החינמית',
  'anon.note':
    'זו הגרסה החינמית, בלי התחברות. הפרויקטים נשמרים רק בדפדפן הזה, במחשב הזה. כדאי להוריד קובץ כדי לשמור עותק.',
  'anon.esp32Blocked':
    'לא זמין בגרסה החינמית, דורש התחברות: תוכניות {esp32} רצות על שרת שלנו. סימולציית מעגלים בזרם ישר (DC) עובדת בלי התחברות.',
  'anon.buildBlocked':
    'לא זמין בגרסה החינמית, דורש התחברות: קומפילציה של קוד משלכם. אפשר להמשיך לערוך את הקוד.',
  'anon.unoEdited': 'שיניתם את קוד הדוגמה. בגרסה החינמית רק הגרסה המוכנה יכולה לרוץ.',
  'anon.restoreExample': 'שחזור קוד הדוגמה',
  'anon.reasonsLabel': 'מה דורש התחברות',
  'build.error.unreachable': 'לא ניתן היה להתחבר לשירות הבנייה. הקוד שלכם שמור; נסו שוב.',
  'build.error.busy': 'שירות הבנייה עמוס. נסו שוב בעוד רגע.',
  'build.error.quota': 'כבר יש לך בנייה בתהליך ובנייה ממתינה. המתינו לסיומן.',
  'build.error.rate_limited': 'יותר מדי בניות בזמן קצר. נסו שוב בעוד כמה דקות.',
  'build.error.cooldown': 'כמה בניות נכשלו ברצף. המתינו כמה דקות לפני בנייה נוספת.',
  'build.error.storage_quota':
    'הבניות השמורות שלך הגיעו למגבלה וכולן בשימוש. עצרו את הריצה ונסו לבנות שוב.',
  'build.error.capability_disabled': 'הרצת קובץ בינארי מוכן אינה זמינה בחשבון שלך.',
  'build.error.refused': 'שירות הבנייה דחה את הבקשה.',
  'build.error.too_large': 'הקוד גדול מדי לבנייה (כל קובץ עד ⁦64 KiB⁩, הפרויקט עד ⁦256 KiB⁩).',
  'build.error.not_an_image': 'שירות הבנייה לא יכול היה להשתמש בקובץ הזה.',
  'build.error.protocol': 'תשובה לא צפויה משירות הבנייה. נסו שוב או טענו מחדש את הדף.',
  'build.failure.timeout': 'הבנייה ארכה יותר ממגבלת הזמן ונעצרה.',
  'build.failure.storage_limit': 'הבנייה השתמשה ביותר מדי אחסון זמני ונעצרה.',
  'build.failure.unsupported_input': 'אי אפשר לבנות את הקוד הזה בסביבה הזו.',
  'build.failure.internal': 'בשירות הבנייה אירעה תקלה פנימית. נסו שוב.',
  'build.failure.capacity_timeout': 'הבנייה המתינה יותר מדי לשירות הבנייה ולא התחילה. נסו שוב.',
  'build.failure.account_disabled': 'הבנייה הופסקה כי הגישה ל-TBI Lab הסתיימה עבור החשבון הזה.',
  'build.failure.size_limit': 'התוכנית לא נכנסת לזיכרון של הלוח.',
  'build.size.flash_too_large':
    'התוכנית גדולה מדי עבור לוח Uno. היא צריכה {used} בתים של זיכרון תוכנית (Flash), ול-Uno יש {max} בתים לתוכניות. הסירו קוד או טבלאות קבועות גדולות.',
  'build.size.ram_too_large':
    'המשתנים של התוכנית צריכים {used} בתים של זיכרון RAM, אבל ל-Uno יש רק {max} בתים. השתמשו במערכים קטנים יותר, או שמרו טקסט קבוע בזיכרון ה-Flash בעזרת F("...").',
  // PLAN-UNO Phase 3 slice 3: Uno facilities refused at Build (`build.feature.uno.<facility>`).
  'build.feature.uno.internal_pull':
    'נגדי pull-up פנימיים (INPUT_PULLUP) עוד לא נתמכים בלוח Uno בסימולטור. השתמשו בנגד חיצוני.',
  'build.feature.uno.adc': 'קריאת כניסות אנלוגיות (analogRead) עוד לא נתמכת בלוח Uno בסימולטור.',
  'build.feature.uno.pwm': 'יציאת PWM (analogWrite) עוד לא נתמכת בלוח Uno בסימולטור.',
  'build.feature.uno.adc_advanced':
    'הסימולטור קורא כניסות אנלוגיות רק עם מתח הייחוס הרגיל של 5 V. שינוי מתח הייחוס (analogReference) או תכנות ישיר של רגיסטרי ה-ADC עוד לא נתמכים בלוח Uno.',
  'build.feature.uno.tone': 'השמעת צלילים עם tone() ו-noTone() עוד לא נתמכת בלוח Uno בסימולטור.',
  'build.feature.uno.pulse_in': 'מדידת פולסים עם pulseIn() עוד לא נתמכת בלוח Uno בסימולטור.',
  'build.feature.uno.interrupt':
    'פסיקות (attachInterrupt, ISR) עוד לא נתמכות בלוח Uno בסימולטור. קראו את הפין בתוך loop() במקום זה.',
  'build.feature.uno.interrupt_peripheral':
    'פונקציית הפסיקה (ISR) הזאת עוד לא נתמכת בלוח Uno בסימולטור. רק הפסיקות בפינים 2 ו-3 (attachInterrupt, INT0/INT1) ופסיקות שינוי פין (PCINT) רצות.',
  'build.feature.uno.timer':
    'תכנות ישיר של הטיימרים (רגיסטרי TCCR, OCR, TIMSK) עוד לא נתמך בלוח Uno בסימולטור. השתמשו ב-millis() וב-delay().',
  'build.feature.uno.i2c': 'אפיק I2C (הספרייה Wire) עוד לא נתמך בלוח Uno בסימולטור.',
  'build.feature.uno.spi': 'אפיק SPI (הספרייה SPI) עוד לא נתמך בלוח Uno בסימולטור.',
  'build.feature.uno.software_serial':
    'הספרייה SoftwareSerial עוד לא נתמכת בלוח Uno בסימולטור. השתמשו ב-Serial (פינים 0 ו-1).',
  'build.feature.uno.eeprom': 'זיכרון EEPROM עוד לא נתמך בלוח Uno בסימולטור.',
  'build.feature.uno.watchdog': 'טיימר ה-watchdog עוד לא נתמך בלוח Uno בסימולטור.',
  'build.feature.uno.sleep': 'מצבי שינה וחיסכון בחשמל עוד לא נתמכים בלוח Uno בסימולטור.',
  'build.feature.uno.cpu_frequency':
    'שינוי שעון המעבד לא נתמך בלוח Uno בסימולטור. ה-Uno עובד ב-16 MHz.',
  'build.feature.uno.hid':
    'מקלדת ועכבר (USB HID) דורשים לוח עם USB מובנה; ה-Uno לא יכול לעשות את זה.',
  'build.feature.uno.library': 'הספרייה {name} עוד לא נתמכת בלוח Uno בסימולטור.',
  // Uno run faults (McuHostErrorCode from @tbi-lab/mcu): the run stops instead of a made-up value.
  'uno.dev.open': 'פתיחת לוח הבדיקה למפתחים',
  'uno.dev.close': 'סגירת לוח הבדיקה למפתחים',
  'uno.dev.heading': 'לוח בדיקה למפתחים: {board}, גרסת פיתוח',
  'uno.dev.note':
    'לפיתוח בלבד. מריץ את תוכנית הבדיקה "הבהוב" על הלוח בדפדפן הזה. שום דבר לא נשלח החוצה.',
  // Phase 7 S3 part 1: program chooser and serial monitor (dev bench).
  'uno.program.legend': 'תוכנית להרצה',
  'uno.program.blink': 'הבהוב: נורית L מהבהבת בערך כל חצי שנייה.',
  'uno.program.hello': 'שלום טורי: מדפיסה "ready", אחר כך שורת זמן בכל שנייה, ועונה למה שמקלידים.',
  'uno.program.changedStopped': 'התוכנית הוחלפה ל{name}. ההרצה נעצרה. לחצו על „הרצה”.',
  'uno.program.changed': 'התוכנית הוחלפה ל{name}.',
  'uno.program.name.blink': 'הבהוב',
  'uno.program.name.hello': 'שלום טורי',
  'uno.program.analog_serial':
    'קריאת פוטנציומטר: מדפיסה את המספרים שנקראים ב-A0 וב-A3 (0 עד 1023) ואת הזמן, כמה פעמים בשנייה. הזיזו את המחוון כדי לשנות את A0.',
  'uno.program.name.analog_serial': 'קריאת פוטנציומטר',
  'uno.program.servo_sweep':
    'סריקת סרוו: סרוו בפין D9 פונה ל-0, ל-90 ול-180 מעלות, אחר כך לכ-93 מעלות (פולס של 1500 מיקרו-שניות) ונשאר שם.',
  'uno.program.name.servo_sweep': 'סריקת סרוו',
  'uno.servo.angle': 'סרוו: {deg} מעלות',
  'uno.servo.idle': 'סרוו: לא פועל',
  'uno.servo.waiting': 'סרוו: ממתין לאות הראשון',
  'uno.pot.label': 'פוטנציומטר על {pin}',
  'uno.pot.end': '{value} וולט',
  'uno.pot.valuetext': '{volts} וולט',
  'uno.pot.readout': 'המתח על {pin}: {volts}.',
  'uno.pot.count': 'הלוח אמור לקרוא בערך {count} מתוך 1023.',
  'uno.pot.liveHint':
    'הערך החי מופיע ביומן הצג הטורי בלוח הבדיקה של Uno. מקש Tab מגיע אליו (היומן הוא אזור שאפשר להתמקד בו); הקריאה לא מוכרזת מעצמה.',
  'uno.pot.hint':
    'מקשי החצים מזיזים ב-{small}, ו-{pageUp} ו-{pageDown} ב-{large}. הפין {pin} מחובר ל-5 וולט וקורא תמיד {count}.',
  'uno.serial.heading': 'צג טורי',
  'uno.serial.baud': 'מהירות: {baud} באוד',
  'uno.serial.baudNone': 'התוכנית עדיין לא הפעילה את Serial.',
  'uno.serial.log': 'טקסט הצג הטורי מהלוח',
  'uno.serial.empty': 'עוד לא הודפס כלום.',
  'uno.serial.dropped': 'נשמרות רק השורות החדשות ביותר. {count} שורות ישנות יותר נמחקו.',
  'uno.serial.speak': 'הקראה בקול של טקסט טורי חדש',
  'uno.serial.speakHint': 'כבויה כברירת מחדל, כדי לא להציף את קורא המסך. לכל היותר פעם בשנייה.',
  'uno.serial.spoken': 'טורי: {text}',
  'uno.serial.spokenMore': '{count} שורות קודמות דולגו. טורי: {text}',
  'uno.serial.input': 'טקסט לשליחה ללוח',
  'uno.serial.send': 'שליחה',
  'uno.serial.sendHint': 'שולחת את הטקסט ושורה חדשה. זמינה בזמן שהתוכנית רצה.',
  'uno.serial.sent': 'נשלח: {text}',
  'uno.serial.notRunning': 'לא נשלח דבר: התוכנית לא רצה. לחצו על „הרצה”.',
  'uno.serial.nothingToSend': 'אין מה לשלוח: כתבו קודם טקסט.',
  'uno.serial.notDelivered.stopped.one': 'בית אחד לא נמסר ללוח: הלוח לא היה פעיל.',
  'uno.serial.notDelivered.stopped': '{count} בתים לא נמסרו ללוח: הלוח לא היה פעיל.',
  'uno.serial.notDelivered.full.one':
    'בית אחד לא נמסר ללוח: מאגר הקלט של הלוח היה מלא ({size} בתים).',
  'uno.serial.notDelivered.full':
    '{count} בתים לא נמסרו ללוח: מאגר הקלט של הלוח היה מלא ({size} בתים).',
  'uno.serial.clear': 'ניקוי',
  'uno.serial.cleared': 'הצג הטורי נוקה.',
  'uno.speed.slow':
    'הלוח רץ לאט מזמן אמת (בערך {speed} מהמהירות הרגילה במחשב הזה), ולכן טקסט טורי מגיע לאט יותר ממה שמהירות האוד קובעת.',
  'uno.speed.announce': 'הלוח רץ לאט מזמן אמת.',
  'uno.controls': 'הרצת Uno',
  'uno.reset': 'איפוס',
  'uno.status.stopped': 'נעצר',
  'uno.status.starting': 'מתחיל',
  'uno.status.running': 'פועל',
  'uno.status.failed': 'נעצר בגלל תקלה',
  'uno.button.pressed': 'הכפתור {ref} נלחץ.',
  'uno.button.released': 'הכפתור {ref} שוחרר.',
  'uno.announce.reset': 'בוצע איפוס. הלוח במצב הדלקה ראשוני.',
  'uno.led.on': 'דולק',
  'uno.led.off': 'כבוי',
  'uno.lcd.name': 'צג LCD, 16 עמודות ושתי שורות',
  'uno.lcd.line1': 'צג LCD, שורה 1: {text}',
  'uno.lcd.line2': 'צג LCD, שורה 2: {text}',
  'uno.lcd.spoken': 'צג LCD, שורה 1: {line1}; שורה 2: {line2}',
  'uno.lcd.blank': 'צג LCD ריק',
  'uno.lcd.scroll': 'תמונת צג LCD, גוללת הצידה (מקשי החצים)',
  'uno.lcd.notice.unpowered': 'אין מתח לצג LCD.',
  'uno.lcd.notice.displayOff': 'צג LCD כבוי: התוכנית כיבתה את התווים.',
  'uno.lcd.notice.noBacklight': 'התאורה האחורית של צג LCD כבויה.',
  'uno.lcd.undefined':
    'תא שמצויר כריבוע ריק מקווקו מכיל תו שאין לו תמונה בצג LCD; ברשימת הטקסט הוא מוקרא כסימן שאלה.',
  'uno.fault.worker_timeout':
    'הלוח לא התחיל לעבוד תוך 5 שניות ולכן נעצר. לחצו על „הרצה” כדי לנסות שוב.',
  'uno.fault.worker_crashed':
    'הלוח הפסיק לעבוד באופן בלתי צפוי. לחצו על „הרצה” כדי להפעיל אותו שוב.',
  'uno.fault.hex_unavailable': 'לא ניתן היה לטעון את תוכנית הבדיקה. טענו את הדף מחדש ונסו שוב.',
  'uno.fault.hex_malformed_line': 'בקובץ התוכנית יש שורה פגומה ולכן אי אפשר להריץ אותו.',
  'uno.fault.hex_bad_checksum': 'קובץ התוכנית לא עבר בדיקת תקינות ולכן אי אפשר להריץ אותו.',
  'uno.fault.hex_unsupported_record': 'בקובץ התוכנית יש חלק שהסימולטור הזה אינו תומך בו.',
  'uno.fault.hex_out_of_range': 'התוכנית גדולה מזיכרון הלוח.',
  'uno.fault.hex_missing_eof': 'קובץ התוכנית לא שלם (חסר סימן הסיום).',
  'uno.fault.hex_empty': 'קובץ התוכנית ריק.',
  'uno.fault.unknown_request': 'הלוח קיבל בקשה שהוא אינו מבין.',
  'uno.fault.mcu_not_loaded': 'לא נטענה תוכנית. לחצו על „הרצה”.',
  'uno.warning.servo_signal':
    'חוט האות של {components} אינו מקבל אות תקין, ולכן הסרוו לא זז. בדקו שהתוכנית מפעילה את הסרוו ({call}) על הפין שחיברתם.',
  'uno.fault.mcu_stopped': 'הלוח נעצר ואינו יכול להמשיך לרוץ. לחצו על „איפוס” ואז על „הרצה”.',
  'uno.fault.mcu_image_too_large': 'התוכנית גדולה מדי לזיכרון הלוח. קצרו אותה ולחצו על „הרצה”.',
  'uno.fault.mcu_time_in_past':
    'הסימולטור קיבל רגע שכבר עבר. זו תקלה בסימולטור ולא טעות שלכם. לחצו על „איפוס” ואז על „הרצה”.',
  'uno.fault.mcu_unknown_pad':
    'נעשה שימוש בפין שאין ללוח הזה, או שאי אפשר להשתמש בו כאן. בדקו את מספרי הפינים בתוכנית ובחיווט ולחצו על „הרצה”.',
  'uno.fault.mcu_bad_value':
    'פין קיבל ערך שאינו מספר תקין (למשל מתח או התנגדות). בדקו את הערכים במעגל ולחצו על „הרצה”.',
  'uno.fault.pad_current_over_abs_max':
    'דרך אחד מפיני הלוח היה עובר זרם גדול מהמקסימום המוחלט שלו, {maxMa} (אולי חסר נגד לנורית {led} שב-{pinD13}?). הוסיפו נגד של כ-{ohm220} בטור לנורית {led} ולחצו על „הרצה”.',
  'uno.fault.unknown': 'הלוח דיווח על בעיה. לחצו על „הרצה” כדי לנסות שוב.',

  'uno.fault.mcu_unsupported_analog':
    'התוכנית קוראת כניסה אנלוגית שהסימולטור לא יכול למדוד כאן (שום דבר לא מחובר אליה, מתח ייחוס חיצוני ב-{aref}, או ערוץ פנימי). ההרצה נעצרה כדי לא להציג קריאה מומצאת.',
  'uno.fault.mcu_unsupported_spi':
    'התוכנית משתמשת ב-{spi} (למשל {spiTransfer}). הסימולטור עדיין לא מדמה רכיבי {spi}, ולכן ההרצה נעצרה כדי לא להמציא את הנתון שחוזר מהרכיב.',
  'uno.fault.mcu_unsupported_input_capture':
    'התוכנית משתמשת בלכידת קלט של טיימר 1 ({icr1}). הסימולטור עדיין לא מדמה אותה, ולכן ההרצה נעצרה.',
  'uno.fault.mcu_unsupported_twi_peripheral':
    'התוכנית הופכת את ה-Uno לרכיב {i2c} עם כתובת משלו ({wireBegin} עם כתובת). בסימולטור ה-Uno יכול רק לנהל את קו ה-{i2c} ({wireBeginNoAddress} בלי כתובת), ולכן ההרצה נעצרה.',
  'uno.fault.mcu_unsupported_watchdog':
    'התוכנית מפעילה את טיימר ה-{watchdog} (למשל {wdtEnable}). הסימולטור עדיין לא מדמה אותו, ולכן אינו יכול לאתחל את הלוח ברגע הנכון. ההרצה נעצרה.',
  'uno.fault.mcu_unsupported_analog_comparator':
    'התוכנית משתמשת במשווה האנלוגי ({acsr}, פינים {pinD6} ו-{pinD7}). הסימולטור עדיין לא מדמה אותו, ולכן ההרצה נעצרה כדי לא להמציא את תוצאת ההשוואה.',
  'build.diagnostics.heading': 'בעיות',
  'build.severity.error': 'שגיאה',
  'build.severity.warning': 'אזהרה',
  'build.severity.note': 'הערה',
  'build.details': 'פרטי הבנייה',
  'build.artifact': 'תמונת קושחה {id}',
  'build.sizes': 'תוכנית {program} מתוך {programMax} בתים · RAM {data} מתוך {dataMax} בתים',
  'build.features.note': 'הקוד משתמש ביכולות שהסימולטור אינו מדמה, ולכן ההרצה חסומה עד שיוסרו:',
  'build.feature.internal_pull': 'נגד Pull-up/Pull-down פנימי',
  'build.feature.interrupt': 'פסיקות GPIO',
  'build.feature.restart': 'אתחול השבב',
  'build.feature.cpu_frequency': 'שינוי תדר המעבד (setCpuFrequencyMhz)',
  'build.feature.wifi': 'תקשורת Wi-Fi',
  'build.feature.bluetooth': "בלוטות'",
  'build.feature.adc': 'כניסה אנלוגית (ADC)',
  'build.feature.pwm': 'יציאת PWM/LEDC',
  'build.feature.pwm_advanced':
    'עמעום חומרתי של LEDC או היפוך היציאה (ledcFade,‏ ledcOutputInvert)',
  'build.feature.dac': 'יציאה אנלוגית (DAC)',
  'build.feature.touch': 'חישת מגע',
  'build.feature.sleep': 'מצבי שינה',
  'build.feature.drive_strength': 'בחירת עוצמת ההנעה של פין (gpio_set_drive_capability)',
  'build.feature.i2c': 'אפיק I2C',
  // Sprint 24 (M3): MicroPython machine.I2C outside the shape the simulator verified.
  'build.feature.i2c_frequency':
    'תדר שעון I2C ‏(freq=) שחסר, שאינו מספר שכתוב בקוד, או שגבוה מ-100 kHz (תדר השעון המדורג של PCF8574)',
  'build.feature.i2c_bus': 'אפיק I2C שאינו אפיק החומרה 0, ‏I2C(0, …)',
  'build.feature.i2c_pins': 'פיני I2C שאינם scl=Pin(22), ‏sda=Pin(21), כמספרים שכתובים בקוד',
  'build.feature.i2c_option': 'אפשרות I2C שהסימולטור לא אימת (timeout=, ארגומנטים אחרים)',
  'build.feature.i2c_operation':
    'פעולת I2C ששום רכיב מדומה אינו עונה עליה (readfrom, ‏readfrom_into, ‏readfrom_mem, ‏writeto_mem, …), או שימוש עקיף ב-machine.I2C',
  // Sprint 28 (L7)
  'build.feature.dynamic_access':
    'שמות שנמצאים רק בזמן ריצת התוכנית (getattr/‏setattr/‏hasattr עם שם מחושב, ‏vars()‎, ‏globals()‎, ‏locals()‎, ‏__dict__, ‏exec, ‏eval, ‏compile, ‏sys.modules), או שימוש במודול machine שלא בצורה machine.Name — הסימולטור לא יכול לבדוק למה הם מגיעים',
  // Sprint 29: no serial input path in a session.
  'build.feature.serial_input':
    'קריאת קלט טורי (input()‎, ‏sys.stdin): המוניטור הטורי מציג רק את הפלט של התוכנית, ולכן התוכנית הייתה ממתינה לנצח',
  // Sprint 28: the owner-only AI model pilot (DEV-Lab builds only).
  'assist.pilot.heading': 'מודל AI (פיילוט לבעלים)',
  'assist.pilot.loading': 'בודק את פיילוט מודל ה-AI…',
  'assist.pilot.unavailable': 'פיילוט מודל ה-AI אינו זמין בשרת הזה.',
  'assist.pilot.disabled': 'כבוי. שום דבר לא נשלח לשום מודל AI. הוא נשאר כבוי עד שהבעלים יאשר:',
  'assist.pilot.notPilot': 'פיילוט מודל ה-AI מוגבל לבעלים.',
  'assist.pilot.reason.no_provider': 'ספק AI ומודל (לא הוגדר אף אחד)',
  'assist.pilot.reason.no_config': 'את הגדרות הפיילוט (לא הותקנו)',
  'assist.pilot.reason.config_invalid': 'הגדרות פיילוט תקינות (ההגדרות המותקנות נדחו)',
  'assist.pilot.reason.mock_not_allowed': 'ספק התבניות אינו מותר בשרת הזה',
  'assist.pilot.reason.no_model': 'את המודל לשימוש',
  'assist.pilot.reason.approval_missing.providerAndModel': 'את הספק ואת המודל',
  'assist.pilot.reason.approval_missing.dataTerms': 'את תנאי שיתוף הנתונים והשמירה של הספק (בדיקה)',
  'assist.pilot.reason.approval_missing.spendCap': 'תקרת הוצאה חודשית קשיחה',
  'assist.pilot.reason.approval_missing.securityReview': 'את סקירת האבטחה של השילוב הזה',
  'assist.pilot.reason.approval_missing.ownerActivation': 'הפעלה מפורשת של הבעלים',
  'assist.pilot.reason.approval_mismatch.providerAndModel':
    'את הספק והמודל המאושרים (המוגדרים שונים)',
  'assist.pilot.reason.approval_invalid.spendCap': 'תקרת הוצאה תקינה',
  'assist.pilot.reason.no_pricing': 'את מחירי המודל (לצורך מגבלות העלות)',
  'assist.pilot.reason.no_credential': 'את פרטי הגישה לספק (מותקנים בשרת, אף פעם לא בדפדפן)',
  'assist.pilot.reason.other': 'תנאי אחר (ראו את מצב השרת)',
  'assist.pilot.model.live':
    'מודל AI חי: {provider} {model}. הוא מסביר את הממצאים שלמעלה; הסימולטור נשאר מקור האמת.',
  'assist.pilot.model.mock': 'ספק תבניות בשרת ({model}): אין מודל AI, שום דבר לא יוצא מ-TBI Lab.',
  'assist.pilot.data.heading': 'מה היה נשלח',
  'assist.pilot.data.sent': 'נשלח עם כל בקשה שתאשרו:',
  'assist.pilot.data.never': 'אף פעם לא נשלח:',
  'assist.pilot.data.instructions':
    'הוראות קבועות (להסביר רק את הממצאים האלה, לצטט ראיות, בלי ערכים חדשים)',
  'assist.pilot.data.locale': 'שפת הממשק שלכם',
  'assist.pilot.data.findings': 'ממצאי הסימולטור (מחושבים שוב בשרת)',
  'assist.pilot.data.circuit': 'המעגל: סוגי הרכיבים, הערכים והחיבורים שלהם',
  'assist.pilot.data.checks_and_results': 'בדיקות חשמליות, תוצאות ודירוגים',
  'assist.pilot.data.build_status': 'מצב הבנייה ועד 20 הודעות (בלי טקסט במירכאות)',
  'assist.pilot.data.code_excerpts':
    'עד 8 קטעי קוד קצרים (בלי הערות וטקסט במירכאות, סודות מוסתרים)',
  'assist.pilot.data.capabilities_and_assumptions': 'יכולות סביבת הריצה והנחות המידול',
  'assist.pilot.data.identity': 'מי אתם (בלי חשבון, שם או דוא״ל)',
  'assist.pilot.data.project_name': 'שם הפרויקט',
  'assist.pilot.data.net_names': 'שמות רשתות שכתבתם',
  'assist.pilot.data.comments_and_strings': 'הערות וטקסט במירכאות מהקוד שלכם',
  'assist.pilot.data.serial_output': 'פלט טורי',
  'assist.pilot.data.screenshots': 'צילומי מסך',
  'assist.pilot.data.whole_source_files': 'קובצי קוד שלמים',
  'assist.pilot.preview': 'הצגת מה בדיוק היה נשלח',
  'assist.pilot.preview.size': '{bytes} בתים, כ-{tokens} טוקנים (הערכה). שום דבר לא נשלח.',
  'assist.pilot.consent':
    'אני מסכים/ה לשלוח בדיוק את זה לספק ה-AI עבור הסבר אחד (גרסת הסכמה {version}).',
  'assist.pilot.send': 'שליחה והסבר',
  'assist.pilot.error.pilot_disabled': 'הפיילוט כבוי בשרת.',
  'assist.pilot.error.not_pilot': 'פיילוט מודל ה-AI מוגבל לבעלים.',
  'assist.pilot.error.consent_required': 'נדרשת הסכמה בגרסה הנוכחית.',
  'assist.pilot.error.rate_limited': 'יותר מדי בקשות; המתינו דקה.',
  'assist.pilot.error.daily_limit': 'הגעתם למגבלה היומית של הפיילוט.',
  'assist.pilot.error.spend_cap': 'תקרת ההוצאה החודשית הייתה נחצית; שום דבר לא נשלח.',
  'assist.pilot.error.token_ceiling': 'תקרת הטוקנים החודשית הייתה נחצית; שום דבר לא נשלח.',
  'assist.pilot.error.provider_error': 'ספק ה-AI לא ענה תשובה שימושית. הממצאים שלמעלה לא הושפעו.',
  'assist.pilot.error.invalid_response': 'תשובת המודל לא עברה את בדיקות הראיות ואינה מוצגת.',
  'assist.pilot.error.timeout': 'ספק ה-AI לא ענה בזמן.',
  'assist.pilot.error.other': 'הבקשה לא הושלמה.',
  // TBI-017 slice 1: הסבר ה-AI (פעולה A).
  'assist.ai.action.explain': 'הסבר המעגל הזה',
  'assist.ai.action.again': 'הסבר מחדש',
  'assist.ai.action.retry': 'ניסיון חוזר',
  'assist.ai.cancel': 'ביטול הבקשה',
  'assist.ai.heading': 'הסבר AI',
  'assist.ai.label': 'נוצר על ידי AI, עלול לטעות. בדקו אותו מול ממצאי הסימולטור שלמעלה.',
  'assist.ai.idle': 'בקשו עם „הסבר המעגל הזה”. שום דבר לא נשלח לפני שתאשרו בשלב הבא.',
  'assist.ai.sending': 'שואלים את ה-AI…',
  'assist.ai.ready': 'התשובה מוכנה. ממצאים שהוסברו: {count}.',
  'assist.ai.cancelled': 'הבקשה בוטלה. ממצאי הסימולטור לא השתנו.',
  'assist.ai.na.unavailable':
    'הסבר AI אינו זמין כאן: שירות ה-AI אינו עונה. ממצאי הסימולטור פועלים כרגיל.',
  'assist.ai.na.disabled': 'הסבר AI אינו זמין כאן: שירות ה-AI כבוי. ממצאי הסימולטור פועלים כרגיל.',
  'assist.ai.na.notAllowed': 'הסבר AI עדיין אינו זמין לחשבון שלכם. ממצאי הסימולטור פועלים כרגיל.',
  'assist.ai.data.unknown': 'קטגוריה אחרת ({id})',
  'assist.ai.consent.title': 'לשלוח את המעגל הזה ל-AI?',
  'assist.ai.consent.intro':
    'כדי להסביר את הממצאים, TBI Lab שולחת לשירות ה-AI שלה את הפריטים שבהמשך, לבקשה הזו בלבד. הפרויקט שלכם אינו משתנה.',
  'assist.ai.consent.retention':
    'TBI Lab שומרת רישום שימוש לכל בקשה (זמן, תוצאה, גודל ועלות, לא המעגל) למשך {days} ימים. תנאי השמירה של ספק ה-AI עצמו טרם אושרו.',
  'assist.ai.consent.version': 'גרסת הסכמה {version}.',
  'assist.ai.consent.cancel': 'ביטול, לא לשלוח כלום',
  'assist.ai.consent.agree': 'הסכמה ושליחה',
  'assist.ai.consent.declined': 'שום דבר לא נשלח.',
  'assist.ai.consent.remembered':
    'הסכמתם לשלוח מעגלים לשירות ה-AI (גרסת הסכמה {version}). ההסכמה נשלחת עם כל בקשה.',
  'assist.ai.consent.withdraw': 'משיכת ההסכמה',
  'assist.ai.consent.withdrawn': 'ההסכמה נמשכה. תישאלו שוב לפני שמשהו יישלח.',
  'assist.ai.preview.label': 'מה בדיוק היה נשלח',
  'assist.ai.preview.loading': 'טוען את התצוגה המקדימה…',
  'assist.ai.preview.ready':
    'התוכן שהיה נשלח מוצג למטה: {bytes} בתים, כ-{tokens} טוקנים (הערכה). שום דבר לא נשלח לספק ה-AI.',
  'assist.ai.preview.error': 'לא ניתן היה לטעון את התצוגה המקדימה. שום דבר לא נשלח.',
  'assist.ai.error.unauthenticated': 'התנתקתם. התחברו שוב ונסו שוב.',
  'assist.ai.error.not_pilot': 'הסבר AI עדיין אינו זמין לחשבון שלכם.',
  'assist.ai.error.pilot_disabled': 'שירות ה-AI כבוי.',
  'assist.ai.error.consent_required':
    'תנאי ההסכמה השתנו. נסו שוב כדי לעיין בגרסה הנוכחית ולאשר אותה.',
  'assist.ai.error.bad_request': 'שירות ה-AI לא קיבל את הבקשה.',
  'assist.ai.error.context_too_large': 'הפרויקט גדול מכדי להסביר אותו בבקשה אחת. שום דבר לא נשלח.',
  'assist.ai.error.rate_limited': 'יותר מדי בקשות. אפשר לנסות שוב בעוד {seconds} שניות.',
  'assist.ai.error.busy': 'שירות ה-AI עסוק. אפשר לנסות שוב בעוד {seconds} שניות.',
  'assist.ai.error.daily_limit': 'הגעתם למגבלה היומית של הסברי AI.',
  'assist.ai.error.spend_cap': 'התקציב החודשי של שירות ה-AI נוצל. שום דבר לא נשלח.',
  'assist.ai.error.token_ceiling': 'המגבלה החודשית של שירות ה-AI נוצלה. שום דבר לא נשלח.',
  'assist.ai.error.cancelled': 'הבקשה בוטלה.',
  'assist.ai.error.timeout': 'ה-AI לא ענה בזמן.',
  'assist.ai.error.provider_error': 'ספק ה-AI לא הצליח לענות.',
  'assist.ai.error.invalid_response':
    'התשובה של ה-AI לא עברה את הבדיקות (מותרות רק טענות שנשענות על הממצאים), ולכן היא לא מוצגת.',
  'assist.ai.error.unavailable': 'שירות ה-AI אינו זמין.',
  'assist.ai.error.internal': 'אירעה שגיאה פנימית בשירות ה-AI.',
  'assist.ai.error.offline': 'אין חיבור לשירות ה-AI. בדקו את הרשת.',
  'assist.ai.error.other': 'הבקשה לא הושלמה.',
  'assist.ai.error.hint.retry': 'ממצאי הסימולטור שלמעלה לא הושפעו. השתמשו ב„ניסיון חוזר”.',
  'assist.ai.error.hint.findings': 'ממצאי הסימולטור שלמעלה לא הושפעו.',
  // TBI-017 slice 2: TBI-018 limit refusals (fallback when the service sends no text) and credits.
  'assist.limit.ai.credits_out':
    'השתמשתם בכל קרדיטי ה-AI שלכם לתקופה הזו. הם יתחדשו ב-{date}. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.ai.credits_out.nodate':
    'השתמשתם בכל קרדיטי ה-AI שלכם לתקופה הזו. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.ai.credits_out_free':
    'נגמרו קרדיטי ה-AI החינמיים שלכם לחודש הזה. הם יתחדשו ב-{date}. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.ai.credits_out_free.nodate':
    'נגמרו קרדיטי ה-AI החינמיים שלכם לחודש הזה. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.ai.daily':
    'הגעתם למגבלה היומית של הסברי AI. היא תתאפס מחר. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.ai.global_off':
    'הסברי ה-AI מושהים כרגע ויחזרו בהמשך. ממצאי הסימולטור ממשיכים לעבוד. הקרדיטים שלכם לא נוצלו.',
  'assist.limit.ai.rate': 'יותר מדי בקשות בזמן קצר. אפשר לנסות שוב בעוד {n} שניות.',
  'assist.limit.ai.rate.nowait': 'יותר מדי בקשות בזמן קצר. המתינו רגע ונסו שוב.',
  'assist.limit.ai.too_long':
    'הפרויקט גדול מדי להסבר AI אחד. שום דבר לא נשלח. ממצאי הסימולטור ממשיכים לעבוד.',
  'assist.limit.system.unavailable': 'שירות ה-AI לא זמין לרגע. לא חויבתם. נסו שוב בעוד רגע.',
  'assist.limit.ai.deep_not_in_plan': 'סוג ההסבר הזה לא כלול במסלול שלכם. אפשר לבקש הסבר רגיל.',
  'assist.limit.wait': 'אפשר לנסות שוב בעוד {seconds} שניות.',
  'assist.ai.credits.left': 'קרדיטי AI שנותרו: {remaining} מתוך {total}.',
  'assist.ai.credits.leftNoTotal': 'קרדיטי AI שנותרו: {remaining}.',
  'assist.ai.credits.plan': 'מסלול: {plan}.',
  'assist.ai.credits.plan.free': 'חינמי',
  'assist.ai.credits.plan.advanced': 'מתקדם',
  'assist.ai.credits.plan.pro': 'Pro',
  'assist.ai.credits.plan.legacy': 'גישה מוקדמת',
  'assist.findings.notAi': 'הם מגיעים מהסימולציה, לא מ-AI.',
  'build.feature.spi': 'אפיק SPI',
  'build.feature.library': 'ספרייה {name}',
  'mcu.runs.program': 'מריץ את הקוד שלו. ערכו אותו בלשונית „קוד”, לחצו על „בנה קוד” ואז על „הרצה”.',
  'mcu.runs.reference': 'מריץ את קושחת הייחוס „{name}”.',
  'mcu.runs.useProgram': 'להשתמש בקוד שלו במקום',
  'mcu.advanced.heading': 'מתקדם',
  'mcu.advanced.runPrebuilt': 'הרצת קובץ בינארי מוכן…',
  'mcu.advanced.note':
    'לתמונה שנבנתה מחוץ ל-TBI Lab: תמונת Flash ממוזגת בגודל 4MB של ESP32 קלאסי (‎.bin). היא לא נבדקת, ולכן יכולות שהסימולטור אינו מדמה מתגלות רק בזמן הריצה. היא לא נשמרת בפרויקט.',
  'mcu.advanced.error.not_an_image': 'הקובץ אינו תמונת Flash ממוזגת בגודל 4MB של ESP32 קלאסי.',
  'mcu.advanced.error.too_large': 'הקובץ גדול מתמונת Flash בגודל 4MB.',
  'mcu.advanced.error.unreachable': 'לא ניתן היה להתחבר לשירות הבנייה כדי להעלות את התמונה.',
  'mcu.advanced.error.busy': 'שירות הבנייה עמוס. נסו שוב בעוד רגע.',
  'mcu.advanced.error.refused': 'שירות הבנייה דחה את התמונה.',
  'mcu.advanced.error.protocol': 'תשובה לא צפויה משירות הבנייה.',
  'sim.error.mcu_multiple': 'בגרסה זו ניתן להריץ לוח ESP32 אחד לכל פרויקט. נמצאו: {components}.',
  'sim.error.mcu_unknown_firmware':
    'הקושחה שנבחרה עבור {components} אינה זמינה בגרסה זו. בחרו קושחה אחרת.',
  'sim.error.mcu_ground_unconnected':
    'חברו את פין ה-GND של {components} ל[[ground]], ואז לחצו על „הרצה”.',
  'sim.error.mcu_pin_without_circuit':
    '{pins} של {components} מחוברים רק לפינים אחרים של הלוח. חברו אותם דרך רכיב במעגל (למשל נגד).',
  'sim.error.runtime.session_create_failed':
    'לא ניתן להפעיל סשן ESP32: שירות הריצה אינו זמין. הפרויקט לא נפגע.',
  'sim.error.runtime.runtime_busy':
    'שירות הריצה של ESP32 עמוס כרגע. נסו שוב בעוד רגע. הפרויקט לא נפגע.',
  'sim.error.runtime.session_quota':
    'כבר יש לך ריצת ESP32 פעילה. עצרו אותה לפני שתתחילו אחרת. הפרויקט לא נפגע.',
  'sim.error.runtime.rate_limited':
    'הופעלו יותר מדי ריצות ESP32 בזמן קצר. נסו שוב בעוד כמה דקות. הפרויקט לא נפגע.',
  'sim.error.runtime.firmware_unavailable':
    'הקושחה שנבחרה אינה זמינה בשירות הריצה. הפרויקט לא נפגע.',
  'sim.error.unmodelled':
    'התוכנית התחילה להשתמש ב{feature}, שהסימולטור אינו ממדל. הסימולציה נעצרה ברגע זה, במקום להציג תוצאה מתה או קריסה.',
  'sim.error.unmodelled.interrupt':
    'התוכנית הפעילה פסיקת GPIO שסביבת הריצה הזו של הסימולטור אינה מוסרת, ולכן הסימולציה נעצרה ברגע זה, במקום להציג תוצאה מתה. פסיקות רמה, NMI,‏ SDIO והתעוררות משינה אינן נמסרות; בחלק מהגרסאות הישנות של סביבת הריצה לא נמסרות פסיקות GPIO כלל, גם לא פסיקות קצה ({edges}; ב־MicroPython:‏ {mpyEdges}). כדי להמשיך, הסירו את הפסיקה וקראו את הפין בלולאה.',
  'sim.error.runtime.unsupported_feature':
    'הקושחה משתמשת ביכולת שסביבת הריצה הזו של הסימולטור אינה תומכת בה. ההרצה נדחתה או נעצרה.',
  'sim.error.runtime.inverted_output':
    'הקושחה הופכת את האות ביציאה של פין מחובר דרך מטריצת ה־GPIO. הסימולטור אינו מדמה יציאות הפוכות.',
  'sim.error.runtime.invalid_attachment': 'פין ESP32 מחובר אינו זמין לשימוש בסימולטור.',
  'sim.error.runtime.startup_failed':
    'לא ניתן היה להפעיל את ה-ESP32. הפרויקט לא נפגע. לחצו על „הרצה” כדי לנסות שוב.',
  'sim.error.runtime.runtime_crashed':
    'שירות הריצה של ESP32 נעצר באופן בלתי צפוי והסשן הסתיים. הפרויקט לא נפגע.',
  'sim.error.runtime.guest_reset':
    'הקושחה ביקשה איפוס של השבב, והסימולטור אינו תומך בכך. הסשן הסתיים; לחצו על „הרצה” להתחלה חדשה.',
  'sim.error.runtime.stalled': 'ה-ESP32 הפסיק להתקדם (למשל, קובץ הקושחה אינו עולה). הסשן הסתיים.',
  'sim.error.runtime.session_lost':
    'סשן ה-ESP32 אבד (החיבור נותק או שהסשן פג). הפרויקט בטוח; לחצו על „הרצה” לסשן חדש.',
  'sim.runtime.expiring':
    'סשן ה-ESP32 יסתיים בתוך דקה (סשן נמשך לכל היותר {minutes} דק׳). הפרויקט שמור; אחר כך לחצו על „הרצה” לסשן חדש.',
  // TBI-018 s3d-5: תור הרצה ומגבלות. עותקי מפתחות השרת limit.sim.*
  // בלי הצעות רכישה / שדרוג / עדיפות (עדיין אין כאלה במוצר).
  'sim.limit.queue':
    'כל מקומות ההרצה תפוסים כרגע. אתם במקום {n} בתור. ההרצה תתחיל אוטומטית כשיתפנה מקום. אפשר להמשיך לערוך בינתיים.',
  'sim.limit.queue.nopos':
    'כל מקומות ההרצה תפוסים כרגע. ההרצה תתחיל אוטומטית כשיתפנה מקום. אפשר להמשיך לערוך בינתיים.',
  'sim.limit.queue_timeout': 'לא התפנה מקום הרצה בזמן סביר. נסו שוב בעוד כמה דקות.',
  'sim.limit.queue_full': 'תור ההרצה מלא כרגע. נסו שוב בעוד כמה דקות.',
  'sim.limit.queue_replaced':
    'המקום שלכם בתור הועבר ללשונית אחרת. אפשר לסגור את הלשונית הזו ולחזור ללשונית השנייה.',
  'sim.limit.cooldown': 'אפשר להתחיל הרצה חינמית חדשה בעוד {n} שניות. אפשר להמשיך לערוך בינתיים.',
  'sim.limit.cooldown.nowait': 'אפשר להתחיל הרצה חינמית חדשה בעוד רגע. אפשר להמשיך לערוך בינתיים.',
  'sim.limit.concurrent':
    'כבר יש לכם הרצה פעילה. אפשר לעצור אותה או לחכות שתסתיים, ואז להתחיל הרצה חדשה.',
  'sim.limit.minutes_out':
    'נגמרו דקות סימולציית ה-ESP32 שלכם לחודש הזה. הן יתחדשו ב-{date}. עדיין אפשר לערוך, לחבר רכיבים ולהריץ את הפותר המקומי בדפדפן.',
  'sim.limit.minutes_out.nodate':
    'נגמרו דקות סימולציית ה-ESP32 שלכם לחודש הזה. עדיין אפשר לערוך, לחבר רכיבים ולהריץ את הפותר המקומי בדפדפן.',
  'sim.limit.minutes_out_free':
    'נגמרו דקות סימולציית ה-ESP32 החינמיות שלכם לחודש הזה. הן יתחדשו ב-{date}. עדיין אפשר לערוך ולחבר רכיבים.',
  'sim.limit.minutes_out_free.nodate':
    'נגמרו דקות סימולציית ה-ESP32 החינמיות שלכם לחודש הזה. עדיין אפשר לערוך ולחבר רכיבים.',
  'sim.limit.daily':
    'הגעתם למגבלה היומית של דקות הסימולציה. היא תתאפס מחר. עדיין אפשר לערוך ולחבר רכיבים.',
  'sim.limit.system_unavailable': 'השירות זמנית לא זמין ולא חויבתם. נסו שוב בעוד רגע.',
  // BETA-G2: the Free kill switch; copy of server key limit.sim.free_paused.
  'sim.limit.free_paused':
    'הרצות חדשות מושהות כרגע. נסו שוב מאוחר יותר. אפשר להמשיך לערוך ולחבר רכיבים בינתיים.',
  // K3-3 (native-speaker review of the Hebrew sim texts is pending): the "Still there?" prompt and the idle end.
  'sim.idle.title': 'עדיין כאן?',
  'sim.idle.body':
    'כבר זמן מה לא זיהינו פעילות בדף הזה. כדי לפנות מקום הרצה למשתמשים אחרים, ההרצה תיעצר בעוד כדקה, אלא אם תבחרו ״להמשיך בהרצה״. עצירת ההרצה לא משנה את הפרויקט.',
  'sim.idle.continue': 'להמשיך בהרצה',
  'sim.idle.stop': 'לעצור עכשיו',
  'sim.idle.failed':
    'לא הצלחנו לאשר מול השרת שאתם עדיין כאן. בחרו שוב ״להמשיך בהרצה״, או ״לעצור עכשיו״. אם לא נצליח לאשר זאת, ייתכן שההרצה תיעצר בקרוב.',
  'sim.limit.session_idle':
    'ההרצה נעצרה אחרי {minutes} דקות ללא פעילות, כדי לפנות מקום הרצה לאחרים. עצירת ההרצה לא שינתה את הפרויקט. לחצו על „הרצה” כדי להתחיל מחדש.',
  'sim.limit.session_idle.one':
    'ההרצה נעצרה אחרי דקה ללא פעילות, כדי לפנות מקום הרצה לאחרים. עצירת ההרצה לא שינתה את הפרויקט. לחצו על „הרצה” כדי להתחיל מחדש.',
  'sim.limit.retry': 'נסו שוב',
  'sim.limit.region_label': 'הודעת מצב הרצה',
  'sim.queue.cancel': 'ביטול',
  'sim.queue.waiting_label': 'מצב תור ההרצה',
  'sim.error.runtime.sim_limit': 'לא ניתן להתחיל הרצה בגלל מגבלת שימוש. הפרויקט לא נפגע.',
  'sim.error.runtime.sim_minutes': 'סשן ה-ESP32 הופסק כי דקות הסימולציה שלכם נגמרו. הפרויקט שמור.',
  'sim.error.runtime.sim_unavailable':
    'סשן ה-ESP32 הופסק כי מדידת השימוש אינה זמינה זמנית. לא חויבתם. הפרויקט שמור; נסו שוב בעוד רגע.',
  'sim.error.runtime.account_disabled':
    'סשן ה-ESP32 הופסק כי הגישה ל-TBI Lab הסתיימה עבור החשבון הזה. הפרויקט שמור בדפדפן הזה.',
  'sim.error.runtime.session_expired':
    'סשן ה-ESP32 הגיע למשך המרבי שלו והסתיים. לחצו על „הרצה” לסשן חדש.',
  'sim.error.runtime.mirror_failed':
    'סשן ה-ESP32 הפעיל לא הצליח להחיל את השינוי שלכם ולכן נעצר. הפרויקט שומר על השינוי.',
  'sim.error.runtime.command_refused':
    'סביבת הריצה של ESP32 דחתה שינוי חי שאינה תומכת בו (ייתכן שהיא ישנה מהאפליקציה), ולכן הסשן נעצר. הפרויקט שומר את השינוי.',
  'sim.error.runtime.commands_rate_limited':
    'שינויים חיים נשלחו מהר יותר ממה שסביבת הריצה של ESP32 מקבלת, ולכן הסשן נעצר. הפרויקט שומר את השינוי; לחצו על „הרצה” כדי להמשיך.',
  'sim.error.runtime.pwm_unsupported':
    'נעשה שימוש ביציאת PWM באופן שהסימולטור אינו יכול לשחזר נאמנה, והסשן הסתיים.',
  'sim.error.pwm.pwm_duty_zero_unverified':
    '{pins} מוציא PWM במחזור עבודה 0, והמעגל מגיב לפין הזה ({components}). הרמה ש־ESP32 אמיתי מוציא במחזור עבודה 0 עדיין לא אומתה, ולכן הסימולטור עוצר במקום לנחש. לכיבוי היציאה, השתמשו ב־ledcDetach()‎ ו־digitalWrite(pin, LOW)‎.',
  'sim.error.pwm.pwm_unsupported_mode': '{pins} משתמש במצב LEDC שהסימולטור אינו תומך בו: {why}.',
  'sim.error.pwm.pwm_load_unsupported':
    'PWM ב־{pins} מגיע אל {components}, שאינו מגיב מיד לאות ממותג. רק נגדים, נורות LED, דיודות ומתגים ניתנים למיצוע נאמן.',
  'sim.error.pwm.pwm_input_unsupported':
    'PWM ב־{pins} מגיע אל כניסת ה־ESP32 ‏{inputs}. קריאת אות PWM אינה מדומה.',
  'sim.error.pwm.pwm_outputs_interact':
    'יציאות ה־PWM ‏{pins} חולקות עומס ({components}). ההשפעה המשולבת שלהן תלויה בחפיפה בין צורות הגל, וזו אינה מדומה.',
  'sim.error.pwm.pwm_supply_limited':
    'ה־PWM ב־{pins} מביא את {components} למגבלת הזרם שלו בחלק מכל מחזור. האופן שבו ספק מעבדה מווסת עומס ממותג בגבול הזרם אינו מדומה, ולכן הסשן נעצר. העלו את מגבלת הזרם של הספק או הקטינו את העומס.',
  'sim.error.pwm.pwm_rate_exceeded':
    'הסקיצה משנה לעיתים קרובות כל כך אילו מבין {pins} ממותגים (או נעצרים על 0% או 100%), שהסימולטור היה צריך יותר מ־1000 פתרונות מעגל לשנייה מדומה, שזו המגבלה שלו. הסשן נעצר במקום להאט או לקרב. שינוי מחזור העבודה בלבד של יציאת PWM פעילה אינו עולה דבר; העבירו יציאות בין PWM לרמה קבועה בתדירות נמוכה יותר.',
  'sim.pwm.why.open-drain': 'יציאת PWM מסוג Open-drain',
  'sim.pwm.why.inverted': 'יציאת PWM הפוכה (היפוך במטריצת ה־GPIO)',
  'sim.pwm.why.low-speed': 'ערוץ איטי (יותר מ־8 ערוצי PWM)',
  'sim.pwm.why.interrupt': 'פסיקות LEDC',
  'sim.pwm.why.dither': 'מחזור עבודה שברי (Dithering)',
  'sim.pwm.why.fade': 'עמעום חומרתי',
  'sim.pwm.why.hpoint': 'היסט מופע שמגיע לסוף המחזור',
  'sim.pwm.why.timer-reset': 'הטיימר שלו מוחזק באיפוס',
  'sim.pwm.why.timer-paused': 'הטיימר שלו מושהה',
  'sim.pwm.why.timer-resolution': 'רזולוציית טיימר מחוץ לטווח 1 עד 20 ביט',
  'sim.pwm.why.timer-apb-clock': 'שעון מעבד מתחת ל־80 MHz, שמשנה את שעון ה־PWM באמצע מחזור',
  'sim.pwm.why.timer-divider': 'מחלק טיימר קטן מ־1',
  'sim.error.runtime.protocol_error':
    'שירות הריצה שלח תשובה בלתי צפויה והסשן הסתיים. הפרויקט לא נפגע.',
  'mcu.heading': 'ריצת ESP32',
  'mcu.notRunning': 'לחצו על „הרצה” כדי לראות רמות פינים ופלט טורי בזמן אמת.',
  'mcu.pins.heading': 'פינים',
  'mcu.pins.pin': 'פין',
  'mcu.pins.support': 'תמיכת הסימולטור',
  'mcu.pins.state': 'חי',
  'mcu.support.digital-io': 'קלט/פלט דיגיטלי',
  'mcu.support.digital-input': 'קלט בלבד',
  'mcu.support.none': 'לא זמין',
  'mcu.caveat.strapping': 'פין Strapping: רמת האתחול אינה נדגמת; תמיד עולה מהזיכרון',
  'mcu.caveat.flash': 'מחובר לזיכרון ה-Flash של המודול',
  'mcu.caveat.console': 'קונסולה טורית (UART0)',
  'mcu.caveat.inputOnly': 'ללא דוחף יציאה, ללא Pull פנימי',
  'mcu.caveat.power': 'פין הזנה',
  'mcu.caveat.enable': 'הפעלת השבב: איפוס אינו מדומה',
  'mcu.note.unsupported':
    'לא מדומה בגרסה זו: Pull-up/Pull-down פנימי, פסיקות GPIO לפי רמה, איפוס שבב, אנלוגי, Wi-Fi.',
  'mcu.level.high': 'HIGH',
  'mcu.level.low': 'LOW',
  'mcu.mode.output': 'יציאה',
  'mcu.mode.input': 'כניסה',
  'mcu.serial.heading': 'פלט טורי',
  'mcu.serial.empty': 'אין פלט עדיין.',
  'mcu.serial.dropped': 'פלט ישן יותר קוצץ ({count} תווים).',
  'mcu.terminal.heading': 'מסוף ESP32',
  'mcu.terminal.idle':
    'לחצו על „הרצה” כדי להפעיל את ה־ESP32. הפלט של המסוף הטורי שלו יופיע כאן, כבר מהאתחול.',
  'mcu.terminal.simTime': '{time} של סימולציה',
  'mcu.terminal.state.idle': 'לא פועל',
  'mcu.terminal.state.starting': 'מתחיל סשן…',
  'mcu.terminal.state.booting': 'מאתחל…',
  'mcu.terminal.state.running': 'רץ',
  'mcu.terminal.state.reconnecting': 'מתחבר מחדש…',
  'mcu.terminal.state.stopping': 'עוצר…',
  'mcu.terminal.state.failed': 'הסשן נכשל',
  'mcu.terminal.state.ended': 'הסשן הסתיים (הפלט האחרון)',
  // Sprint 24 (M1): the end of a MicroPython program, read from its serial output.
  'mcu.programEnd.errorLine': 'התוכנית שלך נעצרה עם שגיאה בשורה {line}.',
  'mcu.programEnd.error': 'התוכנית שלך נעצרה עם שגיאה.',
  'mcu.programEnd.finished': 'התוכנית שלך הסתיימה.',
  'mcu.programEnd.repl':
    'הלוח ממתין כעת בשורת הפקודה של MicroPython ‏(REPL); הסשן ממשיך לרוץ עד שתעצור אותו.',
  'mcu.programEnd.derived':
    'זוהה מתוך הפלט הטורי (ה-traceback ושורת הפקודה של MicroPython עצמו). תוכנית שמדפיסה בעצמה את אותו טקסט תיראה אותו דבר.',
  'mcu.warnings.heading': 'אזהרות ריצה',
  'mcu.warning.output_on_input_only_pad':
    'GPIO{gpio} הוא קלט בלבד: הקושחה ניסתה להפעיל אותו כיציאה, והוא נשאר קלט.',
  'mcu.warning.transient_rejected': 'לחיצה על לחצן לא נמסרה לסשן הפעיל.',
  // Sprint 13 OS-09: I2C diagnostics, specific and actionable.
  'mcu.warning.i2c_wiring.supply_pin':
    '{component}: {gpio} ({line}) מחובר לפין {terminal} של המודול ולא ל־{line}. בדקו את פיני המודול: ייתכן ש־VCC ו־{line} הוחלפו. המודול אינו מגיב.',
  'mcu.warning.i2c_wiring.swapped':
    '{component}: ‏SDA ו־SCL הוחלפו ({sda} מחובר ל־SCL, {scl} ל־SDA). המודול אינו מגיב.',
  'mcu.warning.i2c_no_pullup':
    '{component}: ל־{lines} אין נגד Pull-up, ולכן הקו אינו נח במצב גבוה. הוסיפו Pull-up לכל קו.',
  'mcu.warning.i2c_logic_level':
    '{component}: {lines} נח ברמה שהמודול או ה־ESP32 אינם קוראים כגבוהה. משכו את הקווים למתח ששניהם מקבלים (סף הכניסה של המודול הוא ⁦0.7 ×⁩ מתח האספקה שלו).',
  'mcu.warning.i2c_rate_exceeded':
    'תעבורת ה־I2C חורגת ממה שהסימולטור מעבד בשנייה מדומה; העברות נוספות אינן מאושרות.',
  'mcu.warning.generic': 'אזהרת ריצה: {code}',
  'mcu.connection.reconnecting': 'מתחבר מחדש לסשן ה-ESP32…',
  'mcu.resync': '{count} עדכוני ריצה לא התקבלו בזמן ההתחברות מחדש. הערכים יתעדכנו בשינוי הבא.',
  'mcu.firmware.label': 'קושחה',
  'example.esp32-blink.title': 'ESP32: הבהוב נורית LED',
  'example.esp32-blink.summary':
    'ESP32 קלאסי מריץ קושחה מוכנה מראש שמדליקה ומכבה את GPIO2; נורית ה-LED על GPIO2 מהבהבת. רץ בשירות הריצה של ESP32.',
  'example.esp32-input-echo.title': 'ESP32: מתג בכניסה, LED ביציאה',
  'example.esp32-input-echo.summary':
    'סגרו את המתג או החזיקו את הלחצן: ‏3.3 V מגיעים ל-GPIO34, הקושחה מעתיקה אותו ל-GPIO4 ונורית ה-LED נדלקת. רץ בשירות הריצה של ESP32.',
  'example.esp32-bench.title': 'שולחן ESP32: כניסות ונוריות חיווי',
  'example.esp32-bench.summary':
    'המעגל של מתג בכניסה ו-LED ביציאה על שולחן עבודה מלא יותר: נורית LED אדומה המונעת מ-GPIO4, ונוריות חיווי צהובה (מאחורי דיודת 1N4148) וירוקה המוזנות ישירות מספק ה-‏3.3 V. רץ בשירות הריצה של ESP32.',
  'example.esp32-motion-relay.title': 'ESP32: אזעקת תנועה דרך ממסר',
  'example.esp32-motion-relay.summary':
    'חיישן תנועה PIR על GPIO34; הקושחה מעתיקה אותו ל-GPIO4, שמפעיל טרנזיסטור 2N3904 וממסר ‏5 V (עם דיודת Flyback). מגע הממסר מפעיל את הזמזם ומדליק את נורית האזעקה. לחצו על כיפת החיישן בזמן ריצה כדי ליצור תנועה מולו. רץ בשירות הריצה של ESP32.',
  'example.esp32-night-light.title': 'ESP32: מנורת לילה RGB עם חיישן אור',
  'example.esp32-night-light.summary':
    'מחלק מתח עם חיישן אור על GPIO34, הנקרא כרמה דיגיטלית (ללא ADC): בחושך (מתחת לכ-‏3 lx) הוא נקרא HIGH והקושחה מדליקה את שלושת ערוצי ה-RGB דרך GPIO4: אור לבן. באור (מעל כ-‏110 lx) הוא נקרא LOW; בין הספים ה-ESP32 אינו מבטיח רמה (לא מוגדרת היסטרזיס), ולכן קריאה שם עוצרת את ההרצה. שנו את עוצמת האור בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.esp32-distance-alarm.title': 'ESP32: התראת מרחק אולטרסונית',
  'example.esp32-distance-alarm.summary':
    'חיישן HC-SR04 מודד את המרחק למטרה: GPIO5 שולח פולס הפעלה של 10 מיקרו-שניות, ופולס ההד חוזר אל GPIO18 דרך מחלק מתח של 1 kΩ / 2 kΩ (המודול מוזן מ-‏5 V). הסקיצה מדפיסה את המרחק (רוחב הפולס במיקרו-שניות חלקי 58 = ס"מ); במרחק קטן מ-‏20 ס"מ, GPIO2 מדליק את נורית ה-LED האדומה. שנו את המרחק למטרה בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.esp32-thermo-hygrometer.title': 'ESP32: טמפרטורה ולחות (DHT22)',
  'example.esp32-thermo-hygrometer.summary':
    'חיישן DHT22 / AM2302 על GPIO4, עם נגד Pull-up של 10 kΩ שקו הנתונים היחיד שלו דורש, נקרא בשגרה קצרה ללא ספרייה לפי התזמון שבגיליון הנתונים. הפלט הטורי מציג את הטמפרטורה ואת הלחות היחסית כל 2.5 שניות. שנו את שתיהן בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.esp32-led-fade.title': 'ESP32: עמעום נורת LED ב־PWM',
  'example.esp32-led-fade.summary':
    'analogWrite מניע את GPIO18 באות PWM של 1 kHz; הזרם הממוצע של ה־LED, ואיתו הבהירות, עוקבים אחר מחזור העבודה. העמעום נשאר בין 1 ל־255: מחזור עבודה 0 עדיין אינו מדומה.',
  'example.esp32-logic-and.title': 'ESP32: שער AND עם קריאה חוזרת',
  'example.esp32-logic-and.summary':
    'מדומה חלקית: הדוגמה מראה שני גבולות של גיליונות הנתונים. יציאת ESP32 ולחצן מזינים שער AND מדגם SN74LVC1G08 שמוזן ב-3.0 V (לשתי הכניסות נגדי pull-down של 10 kΩ), שמדליק נורית LED ונקרא חזרה על ידי ה-ESP32. לפני שהתוכנית מתחילה, וכל עוד GPIO18 ב-LOW, המעגל מדומה (הפין ב-LOW צורך לכל היותר 38 µA מנגד ה-pull-down). כש-GPIO18 ב-HIGH הוא מספק כ-330 µA לנגד ה-pull-down של 10 kΩ — יותר מ-100 µA, הגבול שעד אליו הסימולטור מסתמך על רמת יציאה של ESP32 (החלטת בעלים S30-L1) — ולכן המצב הזה נדחה בשמו; ועם נורית ה-LED על היציאה השער מבטיח רק V_OH ≥ 2.4 V, מתחת לסף הקריאה החוזרת. דוגמת המשוב הלוגי מראה את התכנון שעובד: pull-down של 100 kΩ וקריאה חוזרת מיציאת שער שאינה נושאת עומס.',
  'example.esp32-logic-quad-and.title': 'ESP32: רכיב ארבעה שערי AND שמדליק נוריות',
  'example.esp32-logic-quad-and.summary':
    'לא מדומה: הדוגמה מראה גבול של גיליונות הנתונים. שתי יציאות של ESP32 ולחצן מזינים SN74LVC08A (ארבעה שערי AND במארז אחד, הזנה משותפת אחת) שמוזן ב-3.0 V; שער 1 אמור להדליק נורית ושער 2 אמור לשרשר אותו עם הלחצן. גיליון הנתונים של SN74LVC08A חוסם את זרם ההזנה I_CC רק ב-V_CC = 3.6 V כשכל הכניסות ב-V_CC או ב-GND (§5.7), ואת זרם הזליגה של הכניסות רק ב-3.6 V. אף אחד מהתנאים אינו מתקיים כאן (ויציאה של ESP32 לעולם אינה בדיוק באחד מפסי ההזנה), ולכן הרמות של הכניסות המוחזקות דרך נגדי ה-pull-down ומגבלת הזרם של ספק המעבדה אינן מובטחות: הסימולטור דוחה את המעגל בשם הסיבה בכל מצב ואינו מציג טבלת אמת.',
  // Sprint 20 logic examples.
  'example.logic-and-switches.title': 'לוגיקה: שער AND עם שני מתגים',
  'example.logic-and-switches.summary':
    'שני מתגים מזינים שער AND מדגם SN74LVC1G08 שמוזן ב-3.0 V מ-PSU2; נורית ה-LED נדלקת רק כששניהם סגורים. המתגים לוקחים את רמת ה-HIGH מ-PSU1 המכוון ל-5.5 V, ולכל כניסה נגד pull-down של 150 Ω, כך שכל כניסה נמצאת בדיוק ב-5.5 V או ב-GND (סבולת המנוע 1 mV, הנחה הנדסית; זרם הזליגה מזיז כניסה פתוחה לכל היותר 0.75 mV): תנאי הבדיקה של גיליון הנתונים עצמו לזרם ההזנה I_CC של השער (§5.5), החסם ההדוק ביותר שלו (10 µA). גם תכנון פשוט יותר מובטח: ספק אחד של 3.3 V ונגדי pull-down של 10 kΩ שומרים כל כניסה בטווח 0.6 V מ-GND או מ-V_CC (‏I_CC חסום על ידי ΔI_CC, ראו את מחבר החצי). הסתייגויות: התנגדות המגע של מתג אמיתי ב-36.7 mA עלולה להזיז כניסה סגורה ביותר מ-1 mV, ו-5.5 V הוא מתח הכניסה המרבי המומלץ V_I (§5.3), ללא מרווח מעליו. נגד פריקה של 10 kΩ על PSU2 שומר שהספק יספק תמיד לפחות 300 µA: ספק מעבדה אינו יכול לבלוע זרם, וכאשר Y במצב LOW זרם הזליגה של הכניסות עלול לחזור אליו. בחרו בשער כדי לראות את טבלת האמת שלו, את הרמה והמתח של כל פין, ולהחליף את הכניסות מהמפקח.',
  'example.logic-cascade.title': 'לוגיקה: שערים בשרשור, (A·B·C) + D',
  'example.logic-cascade.summary':
    'לא מדומה: הדוגמה מראה גבול של גיליון הנתונים של SN74LVC08A. ארבעה מתגים עם נגדי pull-down; בתוך מארז SN74LVC08A אחד, שער 1 יוצר A·B ומזין את שער 2, שמוסיף את C; שער OR מדגם SN74LVC1G32 משלב את זה עם מתג D ומזין את הנורית, הכול ב-3.0 V. גיליון הנתונים של SN74LVC08A נותן את זרם ההזנה I_CC רק ב-V_CC = 3.6 V ורק כשאין זרם יציאה (I_O = 0), ואת זליגת הכניסה רק ב-3.6 V; כאן היציאות שלו מזינות כניסות של שערים אחרים (הזליגה שלהן היא עומס) ב-3.0 V, ולכן זרם ההזנה שלו, ומגבלת הזרם של הספק, אינם מובטחים: הסימולטור דוחה את המעגל בשמו בכל מצב של המתגים. לשערים בודדים (SN74LVC1G…) יש כלל זרם הזנה ליציאה נושאת עומס, כמו במחבר החצי ובמחבר המלא שבנויים מהם.',
  'example.esp32-logic-override.title': 'ESP32: שער OR עם עקיפה ידנית',
  'example.esp32-logic-override.summary':
    'מדומה חלקית: הדוגמה מראה שני גבולות של גיליונות הנתונים. יציאת ESP32 ומתג מזינים שער OR מדגם SN74LVC1G32 שמוזן ב-3.0 V (לשתי הכניסות נגדי pull-down של 10 kΩ), שמדליק נורית LED ונקרא חזרה על ידי ה-ESP32. כשהמתג פתוח המעגל מדומה, לפני שהתוכנית מתחילה וכל עוד GPIO18 ב-LOW. כש-GPIO18 ב-HIGH הוא מספק כ-330 µA לנגד ה-pull-down של 10 kΩ — יותר מ-100 µA, הגבול שעד אליו הסימולטור מסתמך על רמת יציאה של ESP32 (החלטת בעלים S30-L1) — ועם נורית ה-LED על היציאה רמת ה-HIGH של השער מובטחת רק מ-2.4 V, מתחת לסף הקריאה החוזרת: המצבים האלה נדחים בשמם. דוגמת המשוב הלוגי מראה את התכנון שעובד.',
  // Sprint 24 (M1): MicroPython examples.
  'example.mpy-blink.title': 'MicroPython: הבהוב נורית LED',
  'example.mpy-blink.summary':
    'אותו מעגל כמו בהבהוב של Arduino, מתוכנת ב-MicroPython: ‏main.py מגדיר את GPIO2 כיציאה ומדליק ומכבה את הנורית האדומה (220 Ω אל GND) כל 500 ms באמצעות Pin.value().',
  'example.esp32-pot-threshold.title': 'ESP32: פוטנציומטר ככניסה דיגיטלית',
  'example.esp32-pot-threshold.summary':
    '[[potentiometer]] של ⁦10 kΩ⁩ על ⁦3.3 V⁩ מזין את GPIO34, שתוכנית ה-Arduino קוראת כרמה דיגיטלית: LOW ב-⁦0.825 V⁩ ומטה, HIGH ב-⁦2.475 V⁩ ומעלה. קריאה בתחום שביניהם עוצרת את ההרצה: גיליון הנתונים אינו מבטיח שם רמה ואינו מגדיר היסטרזיס. ‏GPIO4 מדליק את הנורית כשהקריאה HIGH. סובבו את ה[[wiper]] בזמן הריצה. כניסה אנלוגית (⁦analogRead⁩) אינה נתמכת. רץ על שירות זמן הריצה של ESP32.',
  'example.mpy-pot-threshold.title': 'MicroPython: פוטנציומטר ככניסה דיגיטלית',
  'example.mpy-pot-threshold.summary':
    'אותו מעגל [[potentiometer]] ב-MicroPython: ‏⁦Pin(34, Pin.IN).value()⁩ קורא את ה[[wiper]] כ-0 ב-⁦0.825 V⁩ ומטה וכ-1 ב-⁦2.475 V⁩ ומעלה; קריאה בתחום שביניהם עוצרת את ההרצה (גיליון הנתונים אינו מבטיח שם רמה ואינו מגדיר היסטרזיס); ‏GPIO4 מדליק את הנורית. סובבו את ה[[wiper]] בזמן הריצה. ‏⁦machine.ADC⁩ אינו נתמך. רץ על שירות זמן הריצה של ESP32.',
  'example.logic-half-adder.title': 'לוגיקה: מחבר חצי (ארבעה שערים)',
  'example.logic-half-adder.summary':
    'מתחילים. שני מתגים מחברים שתי סיביות בעזרת ארבעה שערים בודדים ב-3.3 V: שער OR ושער NAND של A ו-B מזינים שער AND שנותן את הסכום S = A ⊕ B; שער AND שני נותן את הנשא C = A · B; כל אחד מדליק נורית LED דרך 330 Ω. נגד pull-down של 10 kΩ מחזיק כניסה של מתג פתוח ב-LOW. בחרו שער כדי לראות את טבלת האמת שלו ואת הרמות החיות. למה לא רכיב XOR? גיליון הנתונים של SN74LVC1G86 נותן את זרם ההזנה שלו רק ללא זרם יציאה, ולכן XOR נושא עומס אינו מדומה; בגיליונות של השערים האלה מופיע הכלל ליציאה נושאת עומס. נסו: להוסיף מתג שלישי ומחבר חצי נוסף כדי לבנות מחבר מלא.',
  'example.logic-full-adder.title': 'לוגיקה: מחבר מלא של סיבית אחת (שבעה שערים)',
  'example.logic-full-adder.summary':
    'בינוני: ארבעה שלבים של לוגיקה אמיתית ב-3.3 V. המתגים A, ‏B ונשא הכניסה Cin (נגדי pull-down של 10 kΩ). שער OR, שער NAND ושער AND יוצרים X = A ⊕ B; אותם שלושה שערים על X ו-Cin יוצרים את הסכום S = X ⊕ Cin; שער NAND נוסף משלב את שני שערי ה-NAND לנשא היציאה Cout = A · B + X · Cin. הנוריות מציגות את S ואת Cout: יחד הן סופרות את A + B + Cin בבינארי. בחרו שער כלשהו כדי לראות את טבלת האמת שלו ואת הרמה החיה של הכניסות והיציאה שלו — כולל X ויציאות ה-NAND. נסו: לשרשר מחבר מלא שני למחבר של 2 סיביות.',
  'example.esp32-logic-feedback.title': 'ESP32: ‏משוב לוגי וממסר',
  'example.esp32-logic-feedback.summary':
    'מתקדם: קושחה, שערים לוגיים ושלב הספק יחד. ‏GPIO18 מעלה בקשה (REQUEST) אל שער AND ‏SN74LVC1G08 ב-3.0 V (נגד pull-down של 100 kΩ מחזיק אותה ב-LOW עד שהסקיצה מזינה אותה); מתג ההרשאה (PERMIT) הוא הכניסה השנייה. הסקיצה קוראת את השער בחזרה ב-GPIO4 מיד אחרי כל שינוי ומחליטה: GRANTED (השער ענה HIGH) או DENIED (ההרשאה פתוחה), ואז מורידה את הבקשה ובודקת שהשער עוקב. השער מזין שער AND שני, שמפעיל 2N3904 וממסר 5 V; מגע הממסר מדליק את הנורית. הסימולטור מסתמך על רמת היציאה של ה-ESP32 רק עד 100 µA (החלטת בעלים S30-L1): ב-HIGH הוא נושא לכל היותר 38 µA ‏(33 µA לנגד ה-100 kΩ ועוד 5 µA זליגת הכניסה של השער). נסו: פתחו את מתג ההרשאה בזמן הריצה, או החליפו את ה-pull-down ל-22 kΩ וקראו מדוע זה נדחה.',
  'example.mpy-logic-feedback.title': 'MicroPython: ‏משוב לוגי וממסר',
  'example.mpy-logic-feedback.summary':
    'מתקדם: אותו מעגל כמו ‎“ESP32: משוב לוגי וממסר”‎, ב-MicroPython. ‏main.py מעלה בקשה ב-GPIO18 אל שער AND ‏SN74LVC1G08 ב-3.0 V ‏(pull-down של 100 kΩ), קורא את השער בחזרה ב-GPIO4 מיד אחר כך ומדפיס GRANTED או DENIED (מתג ההרשאה), ואז מוריד את הבקשה ובודק שהשער עוקב. שער AND שני מפעיל 2N3904 וממסר 5 V, שהמגע שלו מדליק את הנורית. הסימולטור מסתמך על רמת היציאה של ה-ESP32 רק עד 100 µA (החלטת בעלים S30-L1). נסו: פתחו את מתג ההרשאה בזמן הריצה, או החליפו את ה-pull-down ל-22 kΩ וקראו מדוע זה נדחה.',
  'example.mpy-adder-monitor.title': 'MicroPython: ‏ESP32 עוקב אחרי מחבר חצי לוגי',
  'example.mpy-adder-monitor.summary':
    'מתקדמים: מתגים, שערים לוגיים וקושחה יחד. מחבר החצי (ארבעה שערים בודדים ב-3.3 V: ‏S = A ⊕ B משערי OR, ‏NAND ו-AND; נשא C = A · B) בנוי משערים אמיתיים; ה-ESP32 רק קורא אותו — את המתגים ב-GPIO32/33, ואת S ו-C ב-GPIO34/35 (כניסות בלבד) — ו-main.py מדפיס כל מצב חדש, בודק אותו מול A + B, ומאיר את הנורית ב-GPIO18 ‏(PWM, ‏1 kHz) חזק יותר לסכום גדול יותר. יציאות השערים אינן נושאות עומס אחר, ולכן רמת ה-HIGH שלהן מובטחת מעל סף הכניסה של ה-ESP32. נסו: להוסיף מחבר מלא, או לספור כמה פעמים מופיע כל סכום.',
  'example.mpy-button.title': 'MicroPython: לחצן מדליק נורית LED',
  'example.mpy-button.summary':
    'החזיקו את הלחצן: ‏3.3 V מגיעים ל-GPIO34 דרך 1 kΩ, ונגד pull-down של 10 kΩ מחזיק אותו ב-LOW כשהלחצן משוחרר (ל-GPIO34 אין pull פנימי). ‏main.py קורא אותו באמצעות Pin.IN כל 10 ms ומעתיק אותו ל-GPIO4, שמזין את הנורית האדומה דרך 220 Ω.',
  'example.mpy-fade.title': 'MicroPython: עמעום נורית LED ב-PWM',
  'example.mpy-fade.summary':
    'machine.PWM מזין את GPIO18 ב-1 kHz; ‏main.py מעלה את duty_u16 מ-2048 עד 63488 ובחזרה (לעולם לא 0). הזרם הממוצע של הנורית עוקב אחרי ה-duty, על המעגל של העמעום ב-Arduino.',
  'example.mpy-lcd-hello.title': 'MicroPython: שלום על צג LCD ב-I2C',
  'example.esp32-lcd-library.title': 'ESP32: ‏LCD עם ספרייה מנוהלת (שלושה קבצים)',
  'example.esp32-lcd-library.summary':
    'מעגל ה-LCD בחיבור I2C עם תוכנית Arduino בשלושה קבצים: ⁦sketch.ino⁩ קורא לפונקציות שמוצהרות ב-⁦display.h⁩ וממומשות ב-⁦display.cpp⁩, שמשתמש בספרייה המנוהלת ⁦LiquidCrystal_PCF8574 2.2.0⁩. הצבת התצוגה הפכה את הספרייה לזמינה: לא מותקן דבר. פתחו את הקוד כדי לראות את הקבצים ואת רשימת הספריות המנוהלות. רץ על שירות זמן הריצה של ESP32.',
  'example.mpy-lcd-library.title': 'MicroPython: ‏LCD עם ספרייה מנוהלת (שני קבצים)',
  'example.mpy-lcd-library.summary':
    'אותו מעגל ב-MicroPython: ⁦main.py⁩ מייבא את ⁦display.py⁩, שמשתמש בספרייה המנוהלת ⁦python_lcd⁩ ‏(⁦I2cLcd⁩). הבנייה מציבה את הספרייה ב-⁦/lib⁩ של המפרש ואת מודולי התוכנית לצד ⁦main.py⁩; המפרש האמיתי מייבא אותם. רץ על שירות זמן הריצה של ESP32.',
  'example.mpy-lcd-hello.summary':
    'המעגל של דוגמת ה-LCD של Arduino, מתוכנת ב-MicroPython: ‏machine.I2C על ערוץ 0 (SCL ב-GPIO22, ‏SDA ב-GPIO21) ב-100 kHz, תדר השעון המדורג של PCF8574, ודרייבר HD44780 קטן שנכתב ב-main.py מציגים “Hello, ESP32!” ואת זמן הפעולה. המודול מוזן ב-4.5 V; שני נגדי ה-pull-up של 4.7 kΩ מחוברים ל-3.3 V.',
  // MicroPython expansion: verified twins (same circuit, the other language).
  'example.mpy-input-echo.title': 'MicroPython: מתג בכניסה, LED ביציאה',
  'example.mpy-input-echo.summary':
    'אותו מעגל כמו ‎“ESP32: מתג בכניסה, LED ביציאה”‎, ב-MicroPython. סגרו את המתג או החזיקו את הלחצן: ‏3.3 V מגיעים ל-GPIO34 (כניסה בלבד, מוחזקת ב-LOW על ידי pull-down של 10 kΩ); ‏main.py קורא אותו באמצעות Pin.IN כל 5 ms ומעתיק אותו ל-GPIO4, שמדליק את נורית ה-LED. רץ בשירות הריצה של ESP32.',
  'example.mpy-bench.title': 'שולחן MicroPython: כניסות ונוריות חיווי',
  'example.mpy-bench.summary':
    'מעגל השולחן של גרסת ה-Arduino, ב-MicroPython: ‏main.py מעתיק את GPIO34 (הכניסה של המתג והלחצן) ל-GPIO4, שמזין את נורית ה-LED האדומה; נוריות החיווי הצהובה (מאחורי דיודת 1N4148) והירוקה מוזנות ישירות מספק ה-‏3.3 V. רץ בשירות הריצה של ESP32.',
  'example.mpy-motion-relay.title': 'MicroPython: אזעקת תנועה דרך ממסר',
  'example.mpy-motion-relay.summary':
    'אותו מעגל כמו אזעקת התנועה של Arduino, ב-MicroPython: חיישן ה-PIR מזין את GPIO34; ‏main.py מעתיק אותו ל-GPIO4, שמפעיל טרנזיסטור 2N3904 וממסר ‏5 V (עם דיודת Flyback). מגע הממסר מפעיל את הזמזם ומדליק את נורית האזעקה. לחצו על כיפת החיישן בזמן ריצה כדי ליצור תנועה מולו. רץ בשירות הריצה של ESP32.',
  'example.mpy-night-light.title': 'MicroPython: מנורת לילה RGB עם חיישן אור',
  'example.mpy-night-light.summary':
    'אותו מעגל כמו מנורת הלילה של Arduino, ב-MicroPython: מחלק המתח עם חיישן האור על GPIO34 נקרא באמצעות Pin.IN כרמה דיגיטלית (machine.ADC אינו נתמך). בחושך (מתחת לכ-‏3 lx) הוא נקרא 1 ו-main.py מדליק את שלושת ערוצי ה-RGB דרך GPIO4: אור לבן. באור (מעל כ-‏110 lx) הוא נקרא 0; בין הספים ה-ESP32 אינו מבטיח רמה, ולכן קריאה שם עוצרת את ההרצה. שנו את עוצמת האור בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.mpy-servo-sweep.title': 'MicroPython: סריקה של סרוו SG90 ב־PWM',
  'example.mpy-servo-sweep.summary':
    'machine.PWM יוצר אות של 50 Hz ב־GPIO18; ‏main.py קובע את duty_u16 לפולסים של 1.0,‏ 2.0 ו־1.5 ms, שנייה כל אחד, שמזיזים את הסרוו ל־0°,‏ 180° ו־90°. המעגל של הסריקה ב-Arduino; הסרוו מוזן מספק המעבדה של 5 V.',
  'example.mpy-distance-alarm.title': 'MicroPython: התראת מרחק אולטרסונית',
  'example.mpy-distance-alarm.summary':
    'אותו מעגל כמו ‎“ESP32: התראת מרחק אולטרסונית”‎, ב-MicroPython. ‏GPIO5 שולח את פולס ההפעלה של 10 מיקרו-שניות; ‏⁦machine.time_pulse_us⁩ מודד את פולס ההד ב-GPIO18 (דרך מחלק המתח של 1 kΩ / 2 kΩ; המודול מוזן מ-‏5 V), עד 30 ms. ‏main.py מדפיס את המרחק (רוחב הפולס במיקרו-שניות חלקי 58 = ס"מ), או הודעה שלא התקבל הד כשאין דבר בטווח; במרחק קטן מ-‏20 ס"מ, GPIO2 מדליק את נורית ה-LED האדומה. שנו את המרחק למטרה בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.mpy-thermo-hygrometer.title': 'MicroPython: טמפרטורה ולחות (DHT22)',
  'example.mpy-thermo-hygrometer.summary':
    'אותו מעגל כמו ‎“ESP32: טמפרטורה ולחות (DHT22)”‎, ב-MicroPython: חיישן DHT22 / AM2302 על GPIO4 עם נגד ה-pull-up של 10 kΩ שקו הנתונים החד-חוטי שלו דורש, הנקרא באמצעות מודול ⁦dht⁩ של המפרש עצמו (⁦dht.DHT22⁩). הפלט הטורי מציג את הטמפרטורה והלחות היחסית כל 2.5 שניות; קריאה שלא נענתה מדפיסה הודעת כשל. שנו את שני הערכים בחלונית המאפיינים בזמן ריצה. רץ בשירות הריצה של ESP32.',
  'example.esp32-button.title': 'ESP32: לחצן מדליק נורית LED',
  'example.esp32-button.summary':
    'אותו מעגל כמו ‎“MicroPython: לחצן מדליק נורית LED”‎, ב-Arduino C++‎. החזיקו את הלחצן: ‏3.3 V מגיעים ל-GPIO34 דרך 1 kΩ, ונגד pull-down של 10 kΩ מחזיק אותו ב-LOW כשהלחצן משוחרר (ל-GPIO34 אין pull פנימי). הסקיצה קוראת אותו באמצעות digitalRead כל 10 ms ומעתיקה אותו ל-GPIO4, שמזין את הנורית האדומה דרך 220 Ω.',
  'example.esp32-adder-monitor.title': 'ESP32: מעקב אחרי מחבר חצי לוגי',
  'example.esp32-adder-monitor.summary':
    'מתקדמים: אותו מעגל כמו ‎“MicroPython: ‏ESP32 עוקב אחרי מחבר חצי לוגי”‎, ב-Arduino C++‎. מחבר החצי (ארבעה שערים בודדים ב-3.3 V: ‏S = A ⊕ B משערי OR, ‏NAND ו-AND; נשא C = A · B) בנוי משערים אמיתיים; ה-ESP32 רק קורא אותו — את המתגים ב-GPIO32/33, ואת S ו-C ב-GPIO34/35 (כניסות בלבד) — והסקיצה מדפיסה כל מצב חדש, בודקת אותו מול A + B, ומאירה את הנורית ב-GPIO18 ‏(LEDC PWM, ‏1 kHz) חזק יותר לסכום גדול יותר. נסו: להוסיף מחבר מלא, או לספור כמה פעמים מופיע כל סכום.',
  'example.esp32-servo-sweep.title': 'ESP32: סריקה של סרוו SG90 ב־PWM',
  'example.esp32-servo-sweep.summary':
    'אות LEDC של 50 Hz ב־GPIO18 עם פולסים של 1.0,‏ 2.0 ו־1.5 ms מזיז את הסרוו ל־0°,‏ 180° ו־90°. הסרוו מוזן מספק המעבדה של 5 V.',
  'example.esp32-lcd-hello.title': 'ESP32: שלום על צג LCD ‏16×2 ב-I2C',
  'example.esp32-lcd-hello.summary':
    'הסקיצה מפעילה את הצג דרך מתאם ה-I2C שלו (PCF8574) בכתיבות Wire פשוטות: שורה 1 אומרת שלום, ושורה 2 סופרת שניות. המודול מוזן מ-‏4.5 V כדי שנגדי ה-Pull-up של הקו (שני נגדים של 4.7 kΩ לספק שני של 3.3 V) ייקראו HIGH בכניסותיו (‏0.7 × 4.5 V = 3.15 V). רץ בשירות הריצה של ESP32.',
  'palette.group.mcu': 'בקר (מיקרו-בקר)',
  // Board pin silkscreen names (Sprint 6): technical tokens, verbatim in every locale.
  'pin.gpio36': 'VP',
  'pin.gpio39': 'VN',
  'pin.gpio34': 'IO34',
  'pin.gpio35': 'IO35',
  'pin.gpio32': 'IO32',
  'pin.gpio33': 'IO33',
  'pin.gpio25': 'IO25',
  'pin.gpio26': 'IO26',
  'pin.gpio27': 'IO27',
  'pin.gpio14': 'IO14',
  'pin.gpio12': 'IO12',
  'pin.gpio13': 'IO13',
  'pin.gnd': 'GND',
  'pin.d0': 'D0',
  'pin.d1': 'D1',
  'pin.d2': 'D2',
  'pin.d3': 'D3',
  'pin.d4': 'D4',
  'pin.d5': 'D5',
  'pin.d6': 'D6',
  'pin.d7': 'D7',
  'pin.d8': 'D8',
  'pin.d9': 'D9',
  'pin.d10': 'D10',
  'pin.d11': 'D11',
  'pin.d12': 'D12',
  'pin.d13': 'D13',
  'pin.a0': 'A0',
  'pin.a1': 'A1',
  'pin.a2': 'A2',
  'pin.a3': 'A3',
  'pin.a4': 'A4',
  'pin.a5': 'A5',
  'pin.gpio23': 'IO23',
  'pin.gpio22': 'IO22',
  'pin.gpio21': 'IO21',
  'pin.gpio19': 'IO19',
  'pin.gpio18': 'IO18',
  'pin.gpio5': 'IO5',
  'pin.gpio17': 'IO17',
  'pin.gpio16': 'IO16',
  'pin.gpio4': 'IO4',
  'pin.gpio0': 'IO0',
  'pin.gpio2': 'IO2',
  'pin.gpio15': 'IO15',
  // Sprint 13 H1: what runs on the ESP32 (packages/domain/src/capabilities.ts).
  // TBI-014: first-run welcome.
  'firstRun.title': 'ברוכים הבאים ל־TBI Lab',
  'firstRun.intro': 'שלושה צעדים למעגל המדומה הראשון שלכם. זה לוקח כדקה.',
  'firstRun.step1': 'פתחו את הדוגמה: נורית LED עם נגד מגביל זרם, מוזנת מספק הכוח של המעבדה.',
  'firstRun.step2': 'לחצו על „הרצה”. הסימולטור פותר את המעגל והנורית נדלקת.',
  'firstRun.step3':
    'קראו את הערך ב[[probe]] שעל הלוח, למשל {probe}, ואת האזהרה בסרגל ההודעות, אם יש: המספרים באים מהסימולטור.',
  'firstRun.start': 'התחילו עם הדוגמה',
  'firstRun.skip': 'דלגו',
  'firstRun.never': 'אל תציגו שוב',
  'firstRun.note': 'שום דבר לא נשלח: הבחירה נשמרת בדפדפן הזה בלבד.',
  'firstRun.opened': 'הדוגמה נפתחה. לחצו על „הרצה” כדי להתחיל את הסימולציה.',
  'firstRun.listLabel': 'צעדים',
  'menu.firstRun': 'ברוכים הבאים וצעדים ראשונים',
  // TBI-014 slice 2: next-step card after the first Run.
  'nextStep.title': 'זה רץ. מה לנסות עכשיו',
  'nextStep.step1': 'שנו את מתח ספק הכוח של המעבדה בזמן הריצה וראו איך {probe} עוקב.',
  'nextStep.step2':
    'לחצו על „עצירה”, בחרו את הנגד, שנו את ההתנגדות שלו בתכונות ולחצו על „הרצה”: זרם הנורית ישתנה.',
  'nextStep.step3': 'השתמשו בכפתור [[probe]] שעל משטח השרטוט כדי לנעוץ מתח או זרם נוספים.',
  'nextStep.dismiss': 'הבנתי',
  'nextStep.listLabel': 'דברים לנסות',
  'nextStep.announce': 'הסימולציה רצה. מעל משטח השרטוט יש כרטיס עם הצעדים הבאים.',
  'menu.capabilities': 'מה רץ על ה־ESP32',
  'capabilities.title': 'מה רץ על ה־ESP32 ב־TBI Lab',
  'capabilities.intro':
    'TBI Lab מריץ את הסקיצ׳ שלכם על ESP32 קלאסי מדומה (ESP32 DevKitC, ‏WROOM-32) ומדמה את המעגל סביבו. הרשימה מפרטת בדיוק מה מדומה, מה מוגבל ומה נדחה. יכולת שנדחית לעולם אינה רצה בשקט: המוצר מודיע על כך לפני הרצה.',
  'capabilities.close': 'סגירה',
  'capabilities.learnMore': 'מה רץ על ה־ESP32?',
  'capabilities.section.firmware': 'יכולות קושחה',
  'capabilities.section.parts': 'רכיבים לצד ESP32',
  'capabilities.section.timing': 'תזמון',
  'capabilities.section.limits': 'מגבלות השירות המשותף',
  'capabilities.status.supported': 'נתמך',
  'capabilities.status.limited': 'נתמך עם מגבלות',
  'capabilities.status.unsupported': 'לא נתמך',
  'capabilities.facility.digital_io.name': 'כניסות ויציאות דיגיטליות',
  'capabilities.facility.digital_io.body':
    'pinMode,‏ digitalWrite ו־digitalRead על הפינים שתרשים הלוח מסמן כזמינים. הרמות והזרמים מגיעים מסימולציית המעגל.',
  'capabilities.facility.serial.name': 'צג טורי (UART0)',
  'capabilities.facility.serial.body':
    'Serial.print ו־Serial.read דרך מסוף ה־ESP32. הטקסט מדויק; תזמון הביטים בקו אינו מדומה.',
  'capabilities.facility.preferences.name': 'Preferences (זיכרון בלתי נדיף)',
  'capabilities.facility.preferences.body':
    'ספריית Preferences פועלת בתוך הרצה אחת. דבר אינו נשמר אחרי עצירה.',
  'capabilities.facility.i2c.name': 'אפיק I2C ‏(Wire)',
  'capabilities.facility.i2c.body':
    'Wire כבקר מול רכיבי ה־I2C הנתמכים, עם כתובות, אישורים (ACK) ורמות Pull-up אמיתיים. משך כל העברה באפיק אינו מדומה.',
  'capabilities.facility.timing.name': 'millis,‏ micros,‏ delay,‏ delayMicroseconds,‏ pulseIn',
  'capabilities.facility.timing.body': 'רצים בזמן מדומה. המגבלות המדויקות מפורטות בסעיף תזמון.',
  'capabilities.facility.dual_core.name': 'שתי ליבות המעבד (משימות FreeRTOS)',
  'capabilities.facility.dual_core.body':
    'משימות רצות על שתי הליבות. סקיצ׳ שמעסיק את ליבה 0 ברציפות עלול לעכב קוד בליבה 1 עד כ־1 ms, ולכן תזמון ברמת מיקרו־שניות אינו נתמך בסקיצ׳ים כאלה.',
  'capabilities.facility.pwm.name': 'יציאת PWM / LEDC ‏(analogWrite,‏ ledcWrite)',
  'capabilities.facility.pwm.body':
    'ערוצי LEDC מהירים, עם תדר ומחזור עבודה מדויקים. המעגל רואה את הממוצע בזמן (נורות LED מתעמעמות; בדיקת הדירוגים משתמשת בזרם השיא). נדחה בהרצה, עם הסיבה: מחזור עבודה 0 שמניע עומס (הרמה שלו בחומרה אמיתית עדיין לא אומתה), עומסים שאינם מגיבים מיד (רק נגדים, נורות LED, דיודות ומתגים מגיבים כך), כניסת ESP32 שקוראת את אות ה־PWM, ויותר מ־8 ערוצים.',
  'capabilities.facility.pwm_advanced.name':
    'עמעום חומרתי והיפוך יציאה של LEDC ‏(ledcFade,‏ ledcOutputInvert)',
  'capabilities.facility.pwm_advanced.body':
    'אינם מדומים. סקיצ׳ שמשתמש בהם נדחה בבנייה. לעמעום, קראו ל־ledcWrite בצעדים.',
  'capabilities.facility.interrupt.name': 'פסיקות GPIO ‏(attachInterrupt)',
  'capabilities.facility.interrupt.body':
    'פסיקות קצה נמסרות: RISING,‏ FALLING ו־CHANGE (ב־MicroPython:‏ IRQ_RISING,‏ IRQ_FALLING). מטפל הפסיקה עשוי לרוץ באיחור של עד פרוסת אמולטור אחת, כי שתי הליבות רצות בתורות. פסיקות רמה, NMI,‏ SDIO והתעוררות משינה אינן מדומות: ההרצה נעצרת עם הודעה על כך. גם פסיקה על כניסה ללא רמה מוגדרת עוצרת את ההרצה. פסיקות קצה דורשות Runtime של הסימולטור שמוסר אותן. ב־Runtime ישן יותר בלעדיהן, תוכנית Arduino שמשתמשת בפסיקות נדחית לפני ההרצה, ותוכנית MicroPython נעצרת כשהיא מפעילה את הפסיקה.',
  'capabilities.facility.internal_pull.name':
    'Pull-up / Pull-down פנימיים (INPUT_PULLUP,‏ INPUT_PULLDOWN)',
  'capabilities.facility.internal_pull.body': 'אינם מדומים. הוסיפו נגד חיצוני למעגל.',
  'capabilities.facility.adc.name': 'כניסה אנלוגית (analogRead,‏ ADC)',
  'capabilities.facility.adc.body': 'אינה מדומה. חיישני אור וחיישנים אחרים נקראים כרמות דיגיטליות.',
  'capabilities.facility.dac.name': 'יציאה אנלוגית (dacWrite)',
  'capabilities.facility.dac.body': 'אינה מדומה.',
  'capabilities.facility.touch.name': 'חישת מגע',
  'capabilities.facility.touch.body': 'אינה מדומה.',
  'capabilities.facility.spi.name': 'אפיק SPI',
  'capabilities.facility.spi.body': 'אינו מדומה.',
  'capabilities.facility.wifi.name': 'רשת Wi-Fi',
  'capabilities.facility.wifi.body': 'אינה מדומה. סקיצ׳ים שמשתמשים ב־Wi-Fi נדחים לפני הרצה.',
  'capabilities.facility.bluetooth.name': 'Bluetooth',
  'capabilities.facility.bluetooth.body': 'אינו מדומה.',
  'capabilities.facility.sleep.name': 'מצבי שינה',
  'capabilities.facility.sleep.body': 'אינם מדומים.',
  'capabilities.facility.drive_strength.name': 'עוצמת ההנעה של פין (gpio_set_drive_capability)',
  'capabilities.facility.drive_strength.body':
    'אינה מדומה: הפינים פועלים בעוצמת ההנעה של ברירת המחדל. קוד שבוחר עוצמה אחרת נדחה בבנייה.',
  'capabilities.facility.restart.name': 'אתחול השבב (ESP.restart)',
  'capabilities.facility.restart.body': 'אינו מדומה. לחצו „עצירה” ואז „הרצה” כדי להתחיל מחדש.',
  'capabilities.facility.cpu_frequency.name': 'שינויי תדר המעבד (setCpuFrequencyMhz)',
  'capabilities.facility.cpu_frequency.body':
    'אינם מדומים: ה־ESP32 פועל ב־240 MHz. קוד שמשנה את תדר המעבד נדחה בבנייה.',
  'capabilities.facility.library.name': 'ספריות Arduino',
  'capabilities.facility.library.body':
    'רצות רק ספריות מובנות של ליבת ה־ESP32 שמופיעות כאן (Preferences; ‏Wire מול רכיבי ה־I2C). ספריות אחרות, כמו DHT או LiquidCrystal_I2C, נדחות; הדוגמאות המוכנות מראות את אותם רכיבים בלעדיהן.',
  'capabilities.timing.electrical_exact':
    'אותות שהרכיבים המדומים שולחים (למשל הד של חיישן) ורמות הפינים שהסקיצ׳ כותב ממוקמים בזמן המדומה המדויק שלהם.',
  'capabilities.timing.polling':
    'הסקיצ׳ מזהה שינוי בכניסה בקריאה הבאה של הפין. בכל מילי־שנייה מדומה יש מרווחים קצרים, עד כ־13 µs, שבהם הליבה המדומה אינה יכולה לרוץ, ולכן שינוי עלול להתגלות מאוחר בשיעור זה.',
  'capabilities.timing.outputs_longer':
    'פולסים שהסקיצ׳ מתזמן ב־delayMicroseconds עשויים לצאת ארוכים עד כ־12 µs, לעולם לא קצרים יותר.',
  'capabilities.timing.busy_core0':
    'אם משימה מעסיקה את ליבה 0 ברציפות, קוד בליבה 1 עלול להתעכב עד כ־1 ms. תזמון ברמת מיקרו־שניות אינו נתמך בסקיצ׳ים כאלה.',
  'capabilities.timing.delay_phase':
    'delay() שומר על אורכו במדויק; היקיצה הראשונה עשויה להגיע עד כ־0.5 ms מאוחר יותר מאשר בלוח אמיתי.',
  'capabilities.timing.pulsein':
    'קריאות pulseIn נמצאות בטווח של מיקרו־שנייה אחת מהרוחב האמיתי; כשקצה נופל לאחד המרווחים הקצרים שלמעלה, קריאה עשויה לסטות עד כ־13.5 µs (כ־2 מ״מ ב־HC-SR04).',
  'capabilities.timing.no_us_claim':
    'TBI Lab אינו מתחייב לתזמון בלתי מוגבל ברמת מיקרו־שניות. אם תזמון מדויק חשוב לפרויקט שלכם, בדקו אותו על לוח אמיתי.',
  'capabilities.limit.runtime_busy':
    'סימולטור ה־ESP32 המשותף מלא כרגע. הפרויקט שלכם לא נפגע; נסו להריץ שוב בעוד רגע.',
  'capabilities.limit.session_quota':
    'כל משתמש מריץ סימולציית ESP32 אחת בכל פעם. עצרו קודם את האחרת.',
  'capabilities.limit.rate_limited':
    'הופעלו יותר מדי הרצות בזמן קצר. המתינו את הזמן המוצג ונסו שוב.',
  'capabilities.limit.session_expired':
    'הרצה מסתיימת אחרי 30 דקות או כשהדף מפסיק להגיב. לחצו „הרצה” כדי להתחיל חדשה.',
  'capabilities.limit.commands_rate_limited':
    'פקדי הרכיבים שונו מהר מדי בזמן ההרצה; חלק מהשינויים נדחו. שנו אותם לאט יותר.',
  'capabilities.parts.supported': 'מדומה לצד ה־ESP32.',
  'capabilities.board.power':
    'איך הלוח מוזן: לוח ה־ESP32 פועל מספק פנימי של 3.3 V, כאילו הוא מוזן דרך מחבר ה־USB שלו. הפינים 3V3 ו־5V שלו אינם חלק מהמעגל המדומה ואי אפשר לחבר אליהם חוטים; חברו את ה־GND שלו לאדמה של המעגל. הרכיבים לידו מקבלים מתח מספק הכוח המעבדתי.',
  // Sprint 13 H2: outside the specified operating range; damage threshold unknown (not "safe").
  'rating.operating.heading': 'מחוץ לתנאי ההפעלה המוגדרים',
  'rating.operating.summary': '{component} מחוץ לטווח ההפעלה המוגדר שלו',
  'rating.operating.row.voltage': 'אספקה: {value} (מקסימום הפעלה מוגדר {limit})',
  'rating.operating.note':
    'מחוץ לטווח ההפעלה המומלץ אך בתוך הערך המקסימלי המוחלט שפורסם: האמינות והתוצאה המדומה אינן מובטחות. השאירו את הרכיב בתוך טווח ההפעלה שלו.',
  // Sprint 13 P2: a value from a pad beyond its characterized point is not a physical value.
  'rating.value.uncharacterized': 'זרם לא ידוע (מחוץ לתחום שהיצרן אפיין)',
  'rating.unrated.summary': '{component} מחוץ לטווח המוגדר שלו; לא פורסם סף נזק',
  'rating.unrated.note':
    'היצרן אינו מפרסם סף נזק למצב זה: הסיכון אינו ידוע, אך אינו אפס. התייחסו אליו כלא בטוח; התוצאה המדומה עשויה שלא להתאים לרכיב אמיתי.',
  'rating.row.gpio_cumulative_current':
    'כל פיני היציאה של ה־ESP32 יחד מספקים {value} (מקסימום מוחלט {limit})',
  'rating.row.gpio_port_current': 'פיני היציאה יחד מעבירים {value} (גבול {limit})',
  // PLAN-UNO stream B: pad rows of a board with per-pin ratings (the Uno), worded by the limit's
  // kind (format.ts ratingRow): an absolute maximum, or the recommended (guaranteed) limit.
  'rating.row.gpio_source_current.absolute':
    '{pin} ביציאה HIGH מספק {value} (מקסימום מוחלט לפין {limit})',
  'rating.row.gpio_source_current.operating':
    '{pin} ביציאה HIGH מספק {value} (מקסימום מומלץ לפין {limit})',
  'rating.row.gpio_sink_current.absolute':
    '{pin} ביציאה LOW בולע {value} (מקסימום מוחלט לפין {limit})',
  'rating.row.gpio_sink_current.operating':
    '{pin} ביציאה LOW בולע {value} (מקסימום מומלץ לפין {limit})',
  'rating.row.gpio_contention.absolute':
    '{pin} ו־{other} מניעים רמות הפוכות על אותו נט: {value} זורם ביניהם (מקסימום מוחלט לפין {limit})',
  'rating.row.gpio_contention.operating':
    '{pin} ו־{other} מניעים רמות הפוכות על אותו נט: {value} זורם ביניהם (מקסימום מומלץ לפין {limit})',
  'rating.row.gpio_short_ground.absolute':
    '{pin} ביציאה HIGH מחובר ישירות ל־GND: {value} (מקסימום מוחלט לפין {limit})',
  'rating.row.gpio_short_ground.operating':
    '{pin} ביציאה HIGH מחובר ישירות ל־GND: {value} (מקסימום מומלץ לפין {limit})',
  'rating.row.gpio_short_supply.absolute':
    '{pin} ביציאה LOW מחובר ישירות ל־+ של ספק: {value} (מקסימום מוחלט לפין {limit})',
  'rating.row.gpio_short_supply.operating':
    '{pin} ביציאה LOW מחובר ישירות ל־+ של ספק: {value} (מקסימום מומלץ לפין {limit})',
  'rating.row.gpio_input_overvoltage.absolute':
    '{pin} בכניסה נמצא ב־{value}, מעבר למתח המקסימלי המוחלט של הפין ({limit})',
  'rating.row.gpio_output_overvoltage.absolute':
    '{pin} ביציאה נדחף ל־{value} על ידי המעגל, מעבר למתח המקסימלי המוחלט של הפין ({limit}); זרם נדחף לתוך מעגל ההנעה של הפין',
  'rating.row.gpio_port_current.source':
    'פיני היציאה {pins} ב־HIGH מספקים יחד {value} (מקסימום מומלץ {limit})',
  'rating.row.gpio_port_current.sink':
    'פיני היציאה {pins} ב־LOW בולעים יחד {value} (מקסימום מומלץ {limit})',
  'rating.row.gpio_port_current.vcc':
    'דרך פין ה־VCC של הבקר עוברים לפחות {value} אל פיני היציאה (מקסימום מוחלט {limit})',
  'rating.row.gpio_port_current.gnd':
    'דרך פין ה־GND של הבקר עוברים לפחות {value} מפיני היציאה (מקסימום מוחלט {limit})',
  // Sprint 13 H2: model limitations (packages/domain/src/capabilities.ts MODEL_LIMITATIONS).
  'limitation.psu_ideal':
    'ספק מעבדה אידיאלי: ללא עכבת מוצא וללא דינמיקה של לולאת הבקרה, והוא אינו יכול לבלוע זרם.',
  'limitation.resistor_ideal': 'ערך מדויק: סבולת ומקדם טמפרטורה אינם ממודלים.',
  'limitation.dc_25c': 'נקודת עבודה DC ב־25 °C: ללא השפעות תרמיות או התחממות עצמית.',
  'limitation.led_card_range':
    'מדויק בטווח הזרמים של עקומות גיליון הנתונים; מחוץ לו התוצאה מסומנת כמחוץ למודל.',
  'limitation.no_breakdown':
    'פריצה בממתח הפוך אינה ממודלת; במקומה נבדק דירוג המתח ההפוך ומוצגת אזהרה.',
  'limitation.switch_ideal': 'מגע אידיאלי: ללא התנגדות מגע וללא ריטוט.',
  'limitation.ldr_typical': 'GL5528 טיפוסי (מרכז מחלקת ההתנגדות שלו), לא רכיב שנמדד.',
  'limitation.ldr_extrapolated': 'מחוץ לטווח 1–100 lx חוק האור מוחצן, והתוצאה מציינת זאת.',
  'limitation.ldr_digital_esp32': 'לצד ESP32 הוא נקרא כרמה דיגיטלית: כניסה אנלוגית אינה נתמכת.',
  'limitation.ldr_no_dynamics': 'זמן התגובה ותלות הטמפרטורה אינם ממודלים.',
  'limitation.buzzer_curve':
    'הזרם עוקב אחר עקומת גיליון הנתונים בטווח 3–6 V; מחוץ לו התוצאה מסומנת כמחוץ למודל.',
  'limitation.buzzer_dc': 'זמזם אקטיבי ב־DC: מדומה האם הוא מזמזם, אך לא הטון ועוצמת הקול.',
  'limitation.piezo_dc_open':
    'זמזם פיאזו פסיבי הוא קיבול (כ־30 nF): במתח קבוע הוא אינו צורך זרם. זרם הטעינה הקצר בכל מעבר של צליל אינו מדומה.',
  'limitation.piezo_pitch_only':
    'הוא משמיע צליל רק כשמזינים אותו באות מתחלף (למשל tone()). גובה הצליל המוצג הוא התדר הנמדד של האות; עוצמת הקול אינה מדומה.',
  'limitation.relay_thresholds':
    'משיכה ושחרור משתמשים בגבולות המובטחים של גיליון הנתונים (3.75 V / 0.5 V), לא ברכיב מסוים.',
  'limitation.relay_no_inductance':
    'השראות הסליל אינה ממודלת, ולכן קוץ המתח בכיבוי אינו מדומה: השתמשו בדיודת Flyback כמו בלוח אמיתי.',
  'limitation.relay_ideal_contacts':
    'מגעים אידיאליים: התנגדות מגע, ריטוט וזמני הפעלה ושחרור אינם ממודלים.',
  'limitation.bjt_dc': 'מודל טרנזיסטור DC ב־25 °C: ללא קיבולים, זמני מעבר או התחממות עצמית.',
  'limitation.bjt_no_breakdown': 'פריצה אינה ממודלת; במקומה נבדקים דירוגי המתח ומוצגת אזהרה.',
  'limitation.pir_static':
    'התנועה היא פקד שאתם קובעים. זמן ההשהיה, זמן החסימה, דקת החימום, הטווח, הזווית והרגישות אינם ממודלים.',
  'limitation.matrix_window':
    'כל נקודה נפתרת מהמעגל; תצוגה סורקת מוצגת לפי מצבה האחרון בכל חלון של 10 ms (ללא התמדת ראייה).',
  'limitation.matrix_no_esp32': 'עדיין אינה זמינה לצד ESP32.',
  'limitation.capacitor_ideal': 'קבל אידיאלי: ללא ESR, זליגה, בליעה דיאלקטרית או קוטביות.',
  'limitation.capacitor_no_esp32': 'רכיבים תלויי־זמן רצים רק במעגלים ללא ESP32.',
  'limitation.hcsr04_target':
    'מטרה שטוחה אחת במרחק שנקבע, באוויר דומם בטמפרטורה שנקבעה; מחוץ לטווח המודול אין הד.',
  'limitation.hcsr04_output': 'התנגדות המוצא של ECHO‏ (100 Ω) היא הנחה: אף מקור אינו מציין אותה.',
  'limitation.hcsr04_retrigger': 'הפעלה חדשה מתעלמת כל עוד ממתין הד.',
  'limitation.supply_below_min':
    'מתחת למתח האספקה המינימלי המודול מוצג ככבוי; מודול אמיתי במצב זה עלול להתנהג באופן בלתי צפוי, והתוצאה מסומנת כמחוץ למודל.',
  'limitation.dht22_tgo':
    'השהיית התגובה של החיישן היא 30 µs, אמצע הטווח 20–40 µs שבגיליון הנתונים.',
  'limitation.dht22_current': 'זרם המדידה של 1–1.5 mA (כ־5 ms לכל קריאה) אינו כלול בתוצאת ה־DC.',
  'limitation.dht22_output':
    'התנגדות מוצא ברמה נמוכה של DATA‏ (100 Ω) היא הנחה: גיליונות הנתונים אינם מציינים אותה.',
  'limitation.lcd_backlight':
    'התאורה האחורית ממודלת לפי 20 mA שבגיליון הנתונים: שרטוט כרטיס המתאם לא נמצא.',
  'limitation.lcd_bus_timing': 'I2C מדומה ברמת העברה: משך ההעברה ורמות הקווים במהלכה אינם מדומים.',
  'limitation.lcd_pullups': 'המודול ממודל ללא נגדי Pull-up על הכרטיס: המעגל חייב לספק אותם.',
  'limitation.esp32_timing': 'התזמון כפוף לחוזה התזמון של V1 (ראו מה רץ על ה־ESP32).',
  'limitation.esp32_pulls': 'נגדי Pull-up ו־Pull-down פנימיים אינם מדומים.',
  'limitation.esp32_drive':
    'כל מניע פין משתמש במאפיין ההנעה בעוצמה המרבית מגיליון הנתונים (40 mA ב־2.64 V); קוד רץ בעוצמת ההנעה של ברירת המחדל, החלשה יותר, וגיליון הנתונים מציין 20 mA עבור GPIO16 ו־GPIO17. מעבר למאפיין זה (פין בעומס יתר או בקצר) הזרם אינו ידוע ואינו מוצג כערך.',
  'limitation.lcd_input_clamp':
    'דיודות ההגנה בכניסות של לוח המתאם אינן ממודלות: SDA או SCL מעל מתח האספקה של המודול ⁦+ 0.5 V⁩ מסומנים (מקסימום מוחלט), והזרם שהיה זורם לתוך הפין אינו מדומה.',
  'sim.part.current.sda': 'כניסת SDA',
  'sim.part.current.scl': 'כניסת SCL',
  'limitation.esp32_input_clamp':
    'דיודות ההגנה בכניסה אינן ממודלות: פין מחוץ לטווח המוגדר שלו מסומן, והזרם המדומה לתוכו אינו אמין.',
  // Sprint 15 (R4): PWM averages, the SG90 servo and the ESP32's LEDC outputs.
  'limitation.pwm_average':
    'כשהרכיב מונע ב־PWM, הערכים המוצגים הם ממוצעים בזמן לאורך צורת הגל (מדויקים לרכיב הזה); בדיקת הדירוגים משתמשת בזרם השיא. הבהירות הנתפסת מקורבת לפי הזרם הממוצע.',
  'limitation.logic_guaranteed_output':
    'היציאה משתמשת באופיין המובטח (המקרה הגרוע) מגיליון הנתונים, לא בערכים טיפוסיים: יציאה של רכיב אמיתי קרובה בדרך כלל יותר לפסי ההזנה.',
  'limitation.logic_supply_rows':
    'ספים ורמות יציאה רק היכן שגיליון הנתונים מפרט אותם (‎1.65–1.95 V, ‏2.3–2.7 V, ‏3.0–3.6 V, ‏4.5–5.5 V). עומסים אמיתיים רק ב-1.65, ‏2.3 או 4.5 V בדיוק (נקודות הבדיקה של היציאה) ועל פני 3.0–3.6 V (נקודות 3 V כחסם, החלטת בעלים PM-1); במתחים אחרים עד 100 µA.',
  'limitation.logic_unknown':
    'כניסה בין V_IL ל-V_IH, מחוץ ל-0–5.5 V, צפה, או מוזנת רק מפין של ESP32 במצב כניסה — נדחית: שום רמה אינה מנוחשת, ולא מניחים "כניסה שולטת". זרם ההזנה במנוחה (I_CC ≤ 10 µA) אינו חלק מהפתרון ומפורט רק כשכל הכניסות ב-5.5 V או ב-GND.',
  'limitation.logic_breakout':
    'מארז ה-SOT-23-5 מוצג על כרטיס מתאם מייצג, כדי שיתאים למטריצה; פריסת הכרטיס להמחשה.',
  'sim.part.state.iccCondition': 'זרם הזנה במנוחה',
  'sim.part.state.deltaIccA': 'ΔI_CC מגיליון הנתונים לכל כניסה ב-V_CC − 0.6 V (מרבי)',
  // Sprint 29 (S29-D1)
  'sim.part.state.iccBasis': 'בסיס החסם',
  'sim.part.state.iccBasis.deltaIcc':
    'I_CC ועוד ΔI_CC לכל כניסה בטווח 0.6 V מ-GND או מ-V_CC (החלטת בעלים S29-D1, הנחה הנדסית)',
  'sim.part.state.deltaIccInputs': 'כניסות שנספרו עם ΔI_CC',
  'limitation.logic_1g04_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G04 ‏§5.6: ‏t_pd ‏0.7–3.3 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_1g32_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G32 ‏§5.6: ‏t_pd ‏0.9–3.6 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_1g02_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G02 ‏§5.6: ‏t_pd ‏0.8–3.6 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_1g86_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G86 ‏§5.6: ‏t_pd ‏0.6–4 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_1g00_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G00 ‏§5.6: ‏t_pd ‏0.8–3.8 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_1g08_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC1G08 ‏§5.6: ‏t_pd ‏0.8–3.6 ns ב-V_CC ‏3.3 V ± 0.3 V, ‏C_L = 15 pF, ‏−40 °C עד 85 °C). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'sim.part.state.iccCondition.notSupply': 'לא מאופיין במתח הזנה זה (לא נכלל למעלה)',
  'sim.part.state.iccCondition.notInputs':
    'לא מאופיין: כניסה אינה במתח הבדיקה של I_CC בגיליון הנתונים (לא נכלל למעלה)',
  'sim.error.logic_input_floating.mcu_input':
    '{components}: דבר אינו מזין את כניסה {pin}. המקור האפשרי היחיד ברשת שלה (ישירות או דרך נגדים) הוא {pads}, פין של ESP32 במצב כניסה (עכבה גבוהה), למשל לפני ש-setup() של הקושחה הופך אותו ליציאה. לכניסת CMOS שאינה מוזנת אין רמה מוגדרת (גיליון הנתונים: אין להשאיר כניסות CMOS צפות). הוסיפו נגד pull-down או pull-up ‏(TI ממליצה על 10 kΩ) כדי שהכניסה תהיה מוגדרת כשהפין אינו מזין.',
  'sim.error.logic_input_floating.mcu_inputs':
    '{components}: דבר אינו מזין את כניסה {pin}. המקורות האפשריים היחידים ברשת שלה (ישירות או דרך נגדים) הם {pads}, פינים של ESP32 במצב כניסה (עכבה גבוהה), למשל לפני ש-setup() של הקושחה הופך אותם ליציאות. לכניסת CMOS שאינה מוזנת אין רמה מוגדרת (גיליון הנתונים: אין להשאיר כניסות CMOS צפות). הוסיפו נגד pull-down או pull-up ‏(TI ממליצה על 10 kΩ) כדי שהכניסה תהיה מוגדרת כשהפינים אינם מזינים.',
  'sim.error.logic_input_floating.mcu_input.board':
    '{components}: דבר אינו מזין את כניסה {pin}. המקור האפשרי היחיד ברשת שלה (ישירות או דרך נגדים) הוא {pads}, פין של הלוח במצב כניסה (עכבה גבוהה), למשל לפני ש-setup() של התוכנית הופך אותו ליציאה. לכניסת CMOS שאינה מוזנת אין רמה מוגדרת (גיליון הנתונים: אין להשאיר כניסות CMOS צפות). הוסיפו נגד pull-down או pull-up ‏(TI ממליצה על 10 kΩ) כדי שהכניסה תהיה מוגדרת כשהפין אינו מזין.',
  'sim.error.logic_input_floating.mcu_inputs.board':
    '{components}: דבר אינו מזין את כניסה {pin}. המקורות האפשריים היחידים ברשת שלה (ישירות או דרך נגדים) הם {pads}, פינים של הלוח במצב כניסה (עכבה גבוהה), למשל לפני ש-setup() של התוכנית הופך אותם ליציאות. לכניסת CMOS שאינה מוזנת אין רמה מוגדרת (גיליון הנתונים: אין להשאיר כניסות CMOS צפות). הוסיפו נגד pull-down או pull-up ‏(TI ממליצה על 10 kΩ) כדי שהכניסה תהיה מוגדרת כשהפינים אינם מזינים.',
  'limitation.logic_package_dc_no_delay':
    'DC בלבד: השהיית ההתפשטות אינה מדומה (גיליון הנתונים של SN74LVC08A ‏§5.9, ‏−40 °C עד 85 °C: ‏t_pd ‏1–4.1 ns ב-V_CC ‏3.3 V ± 0.3 V; ‏1–4.8 ns ב-2.7 V; ‏1–6.9 ns ב-2.5 V ± 0.2 V; ‏1–9.8 ns ב-1.8 V ± 0.15 V). מעגלים שתלויים בה נדחים: משוב בין שערים (נעילות, מתנדים), PWM לתוך שער, שעונים.',
  'limitation.logic_package_input_band':
    'כניסה בין V_IL ל-V_IH, מחוץ ל-0–5.5 V, צפה, או מוזנת רק מפין של ESP32 במצב כניסה — נדחית: גיליון הנתונים אינו נותן שם רמה ואינו נותן זרם הזנה. זרם ההזנה במנוחה (I_CC ≤ 10 µA) אינו חלק מהפתרון ומפורט רק ב-V_CC = 3.6 V כשכל הכניסות ב-V_CC או ב-GND.',
  'limitation.logic_package_supply_rows':
    'ספים ורמות יציאה רק היכן שגיליון הנתונים של SN74LVC08A מציג אותם (‎1.65–1.95 V, ‏2.3–3.6 V). עומסים אמיתיים רק ב-1.65, ‏2.3, ‏2.7 או 3.0 V בדיוק, היכן שנקודות הבדיקה של היציאה; בכל מתח אחר (כולל 3.3 V) עד 100 µA. החסם של מחלקת 3.3 V שמשמש לשערים הבודדים אינו מוחל: גיליון נתונים זה אינו מצהיר על הנעה ב-3.3 V.',
  'limitation.logic_package_unused_inputs':
    'גיליון הנתונים דורש שכל כניסה שאינה בשימוש תוחזק ב-V_CC או ב-GND: כניסה צפה, גם של שער שאינו בשימוש, נדחית.',
  'limitation.logic_package_unpowered':
    'אין בגיליון הנתונים מפרט למצב ללא הזנה (I_off): כש-V_CC הוא 0 V הרכיב נדחה, ואינו מדומה ככבוי.',
  'limitation.logic_package_breakout':
    'מארז ה-SOIC-14 מוצג על כרטיס מתאם מייצג, כדי שיתאים למטריצה; פריסת הכרטיס להמחשה. הספק הפיזור אינו מדומה ואינו נבדק: ה-500 mW בגיליון הנתונים (‏§5.1, מופחת מעל 70 °C במארז D) הם דירוג מאמץ מרבי מוחלט, לא מגבלת הפעלה. גם ‎±50 mA ליציאה ו-‎±100 mA לפיני ההזנה הם ערכים מרביים מוחלטים: מסומנים, ולעולם אינם משמשים כמגבלת עומס.',
  'param.powerRating': 'הספק נקוב',
  'model.resistor.koa_cf_1_4': 'פחם ¼ W (KOA CF1/4)',
  'model.resistor.koa_cfs_1_2': 'פחם ½ W (KOA CFS1/2)',
  'limitation.resistor_rating':
    'ההספק הנקוב מגיליון הנתונים של הסדרה שנבחרה (KOA CF1/4 ‏¼ W או CFS1/2 ‏½ W ב-70 °C, בהפחתה עד 0 W ב-155 °C), בטמפרטורת סביבה של 25 °C. מעליו התוצאה מחוץ לתנאים המפורטים; לא מוסק נזק. ההתנגדות קבועה: סחיפה בגלל התחממות עצמית אינה ממודלת.',
  'limitation.servo_supply_current':
    'זרם ההזנה אינו ממודל: ספק חלש או פין 3.3 V אינם מוצגים כשוקעים תחת עומס הסרוו.',
  'limitation.servo_thresholds':
    'TowerPro אינה מציינת את ספי הרמה הלוגית של האות; המודל מניח 2.0 V לרמה גבוהה ו־0.8 V לרמה נמוכה.',
  'limitation.servo_supply_range': 'מדומה רק בהזנה של 4.8–6.0 V; מחוץ לטווח הזה הסרוו נשאר במקומו.',
  'limitation.servo_mapping':
    'פולסים של ⁦1.0–2.0 ms⁩ מסובבים את הזרוע מ־⁦0°⁩ עד ⁦180°⁩. זו ברירת המחדל, גם ב־⁦ESP32⁩. ב־⁦Uno⁩ ספריית ⁦Servo⁩ משתמשת ב־⁦544–2400 µs⁩ עבור ⁦0–180°⁩. לכן אותו פולס מציג זווית אחרת בשני הלוחות. יחידות ⁦SG90⁩ אמיתיות שונות זו מזו. חלקן מסתובבות רק כ־⁦150°⁩. המודל מתעלם משינוי קטן מ־⁦10 µs⁩. הזרוע נעה במהירות ⁦600°/s⁩. אין מומנט ואין עומס.',
  'limitation.servo_frames':
    'פולסים של 400–2600 µs מתקבלים כשהמרווח בין מסגרות הוא עד 50 ms; התגובה למסגרות קצרות בהרבה מ־20 ms אינה מוגדרת על ידי היצרן.',
  'limitation.esp32_pwm':
    'PWM ‏(LEDC): מחזור עבודה 0 שמניע עומס, יותר מ־8 ערוצים, עמעום חומרתי והיפוך יציאה נדחים; זמני הרמה הגבוהה מדויקים עד מחזור שעון LEDC אחד.',
  'inspector.limitations': 'מגבלות המודל',
  // Sprint 13 H4: first-run guide.
  'onboarding.heading': 'צעדים ראשונים',
  'onboarding.intro':
    'TBI Lab היא סביבת עבודה הנדסית לאלקטרוניקה. היא מדמה את ה־ESP32 הקלאסי ואת המעגל סביבו, כאן בדפדפן שלכם.',
  'onboarding.quick.heading': 'ההתחלה המהירה: בלי בנייה ובלי המתנה',
  'onboarding.quick.body':
    'פתחו מעגל LED קטן, לחצו „הרצה” בסרגל העליון, בחרו את הנגד ⁦R1⁩ ושנו את ערכו. זרם ה־LED משתנה בהתאם.',
  'onboarding.quick.open': 'פתיחת דוגמת ה־LED',
  'onboarding.step1': 'פתחו אחת מדוגמאות ה־ESP32 שלמטה, למשל אזעקת המרחק.',
  'onboarding.step2': 'בלשונית הקוד, לחצו על "בנה קוד". הבנייה הראשונה עשויה להימשך כדקה.',
  'onboarding.step3':
    'לחצו „הרצה”. בזמן ההרצה, בחרו רכיב ושנו את מה שהוא חש (מרחק, טמפרטורה, אור, תנועה): הקושחה והמעגל מגיבים.',
  'onboarding.note':
    'הפרויקטים נשמרים בדפדפן הזה בלבד: השתמשו בייצוא כדי לשמור עותק. סימולטור ה־ESP32 משותף למשתמשים; אם הוא תפוס, נסו שוב בעוד רגע.',
  'onboarding.dismiss': 'הבנתי',
  'onboarding.show': 'הצגת צעדים ראשונים',
  // Sprint 13 H7 (shown only when a deployment configures the form).
  'menu.feedback': 'שליחת משוב',
  // Sprint 14: in-app problem reports (shown only when a deployment enables them).
  'menu.reportProblem': 'דיווח על בעיה…',
  'report.counter.label': '{count} מתוך {max} תווים',
  'report.category.legend': 'תחום',
  'report.blocking': 'הבעיה מונעת ממני להמשיך',
  'report.disclosure.heading': 'מה נשלח',
  'report.disclosure.always': 'בכל דיווח נשלחים הפרטים הבאים. פרט שאינו חל לא נשלח:',
  'report.disclosure.item.text':
    'סוג הדיווח והטקסט שכתבתם. בדיווח על בעיה: התחום והאם הבעיה חוסמת אתכם. בבקשה ל[[component]] חדש: שם ה[[component]], אם כתבתם אותו.',
  'report.disclosure.item.app':
    'שפת הממשק, המסך שבו אתם נמצאים (פרויקטים או עורך), גרסת האפליקציה ומזהה הבנייה שלה.',
  'report.disclosure.item.sim':
    'מצב הסימולציה, וקוד השגיאה אם היא נכשלה. אם לסימולציה יש הרצת ⁦ESP32⁩: מזהה ההרצה.',
  'report.disclosure.item.browser': 'שם הדפדפן, מספר הגרסה הראשי שלו ומערכת ההפעלה.',
  'report.disclosure.server': 'השרת שלנו מוסיף:',
  'report.disclosure.item.account':
    'קוד שמזהה את החשבון שאיתו נכנסתם (לא את כתובת הדוא״ל), מזהה לדיווח, מועד הקבלה, גרסת השרת ומזהה הבנייה של השרת.',
  'report.disclosure.item.run':
    'אם הדיווח נוגע להרצת ESP32 שלכם: מצבה, סיבת הסיום, התוצאה, כמה זמן עבר מאז שנוצרה, כמה זמן עבר מאז שהסתיימה והזמן המדומה שלה.',
  'report.disclosure.notSent':
    'הפרויקט, המעגל, הקוד וצילומי מסך אינם נשלחים. נא לא לכלול מידע אישי.',
  'report.disclosure.retention': 'הדיווחים נמחקים לאחר 90 יום לכל היותר.',
  'report.problem.descriptionRequired': 'תארו את הבעיה.',
  'report.problem.descriptionTooLong': 'קצרו את התיאור ל־{max} תווים לכל היותר.',
  'report.problem.categoryRequired': 'בחרו תחום.',
  'report.send': 'שליחת הדיווח',
  'report.sending': 'בשליחה…',
  'report.cancel': 'ביטול',
  'report.close': 'סגירה',
  'report.sent.heading': 'הדיווח התקבל',
  'report.sent.body': 'תודה. הדיווח התקבל ונשמר. אם תפנו אלינו לגביו, ציינו את המזהה:',
  'report.failed.rate_limited':
    'שלחתם כמה דיווחים לאחרונה. הטקסט שלכם נשמר כאן: נסו שוב בעוד {minutes} דק׳.',
  'report.failed.unavailable':
    'לא ניתן לקבל דיווחים כרגע. הטקסט שלכם נשמר כאן: נסו שוב מאוחר יותר.',
  'report.failed.signed_out': 'פג תוקף הכניסה שלכם. העתיקו את הטקסט, היכנסו שוב ושלחו אותו.',
  'report.failed.rejected': 'לא ניתן היה לקבל את הדיווח. בדקו את הטקסט ונסו שוב.',
  'report.failed.network':
    'השרת לא אישר את הדיווח, ולכן ייתכן שלא התקבל. הטקסט שלכם נשמר כאן: אפשר לשלוח אותו שוב.',
  'limitation.potentiometer_position_grid': 'המיקום נקבע בצעדים של ⁦0.01 %⁩.',
  'rating.row.track_current':
    'זרם {value}: מעל זרם המסלול בהספק המדורג ⁦0.05 W⁩ ({limit}), מחוץ לתנאי הדירוג של גיליון הנתונים',
  'error.param.off_grid': 'מיקום ה[[wiper]] נקבע בצעדים של ⁦0.01 %⁩.',
  // Sprint POT-UNITS: the potentiometer.
  'component.component.potentiometer.name': '[[potentiometer]]',
  'terminal.potEndA': 'קצה A (פין 1)',
  'terminal.wiper': '[[wiper]] W (פין 2)',
  'terminal.potEndB': 'קצה B (פין 3)',
  'model.potentiometer.bourns_ptv09a_linear': 'סיבובי 9 מ"מ, ליניארי (Bourns PTV09A)',
  'param.totalResistance': 'התנגדות כוללת (A–B)',
  'param.wiperPosition': 'מיקום ה[[wiper]] (מ-A)',
  'sim.part.current.aw': 'זרם A → W',
  'sim.part.current.wb': 'זרם W → B',
  'sim.part.current.wiper': 'זרם אל ה[[wiper]]',
  'sim.part.voltage.component.potentiometer': 'מתח A–B',
  'sim.part.state.component.potentiometer.resistanceAW': 'התנגדות A–W',
  'sim.part.state.component.potentiometer.resistanceWB': 'התנגדות W–B',
  'sim.part.state.component.potentiometer.power': 'הספק מתבזבז (כל המסלול)',
  'sim.part.state.component.potentiometer.wiperVoltage': 'מתח ה[[wiper]] ביחס ל-GND',
  'sim.part.state.component.potentiometer.residualMaxOhm':
    'התנגדות שיורית בקצה (מקסימום לפי גיליון הנתונים, לא מדומה)',
  'sim.results.potNearEnd':
    'ה[[wiper]] נמצא בתוך תחום ההתנגדות השיורית של קצה המסלול לפי גיליון הנתונים. ‏PTV09A אמיתי משאיר שם בין 0 ל-{bound}, וזה אינו מדומה: הערכים שתלויים בקצה הזה הם הגבול של מסלול אידיאלי, לא חיזוי מדויק.',
  'limitation.potentiometer_linear':
    'מסלול ליניארי בלבד: שני מקטעים אידיאליים שסכומם ההתנגדות הכוללת, ביחס ישר למיקום. המיקום הוא חלק המסלול בין A ל[[wiper]], לא זווית הציר; מסלול לוגריתמי אינו מוצע.',
  'limitation.potentiometer_end_resistance':
    'התנגדות הקצה מקורבת ל־⁦0 Ω⁩: ב־⁦0 %⁩ וב־⁦100 %⁩ ה[[wiper]] נוגע בקצה ישירות. גיליון הנתונים נותן לה רק חסם עליון (⁦500 Ω⁩ או ⁦1 %⁩ לכל היותר).',
  'limitation.potentiometer_tolerance': 'ערך נומינלי: סבולת ההתנגדות ⁦±20 %⁩ אינה ממודלת.',
  'limitation.potentiometer_power':
    'דירוג הספק ⁦0.05 W⁩ לכל המסלול (גיליון הנתונים של PTV09A), בטמפרטורת סביבה ⁦25 °C⁩. מקטע או [[wiper]] שזורם בהם זרם גדול מזה שזורם בכל המסלול ב־⁦0.05 W⁩ (⁦√(0.05 W / R)⁩) מסומנים כחורגים מתנאי הדירוג של גיליון הנתונים: אזהרה שמרנית, לא סף נזק. התנהגות הנזק אינה מאופיינת.',
  'limitation.potentiometer_wiper_current':
    'התנגדות המגע של ה[[wiper]] וזרם מרבי דרכו אינם בגיליון הנתונים: התנגדות המגע אינה ממודלת; הזרם דרך ה[[wiper]] נבדק רק מול זרם המסלול בתנאי הדירוג שלעיל.',
  'limitation.potentiometer_no_adc':
    'לצד ESP32 ה[[wiper]] נקרא כרמה דיגיטלית: כניסה אנלוגית (ADC) אינה נתמכת.',
  // Sprint 27: מנפה התקלות הניסיוני (DEV-Lab בלבד).
  'assist.button': 'ניתוח המעגל',
  'assist.button.title': 'ניסיוני: הסבר של מה שהסימולטור מצא בפרויקט הזה',
  'assist.panel.title': 'מנפה תקלות במעגל',
  'assist.panel.experimental': 'ניסיוני · DEV בלבד',
  'assist.panel.intro':
    'אוסף את מה שהסימולטור כבר יודע על הפרויקט (בדיקות המעגל, התוצאה החשמלית, הבנייה וההרצה) ומסביר אותו. דבר בפרויקט שלכם אינו משתנה.',
  'assist.panel.analyze': 'ניתוח',
  'assist.panel.again': 'ניתוח מחדש',
  'assist.panel.cancel': 'ביטול',
  'assist.panel.close': 'סגירה',
  'assist.panel.analyzing': 'מנתח…',
  'assist.panel.stale': 'הפרויקט השתנה אחרי הניתוח הזה. נתחו מחדש כדי לעדכן אותו.',
  'assist.findings.heading': 'ממצאי הסימולטור',
  'assist.findings.note':
    'מהבדיקות של המוצר עצמו, מהמנוע החשמלי, משירות הבנייה ומזמן הריצה. הם מקור האמת.',
  'assist.findings.none': 'אין ממצאים.',
  'assist.explain.heading': 'הסבר',
  'assist.explain.mock':
    'ניסיוני: טקסט מתבנית של ספק דמה דטרמיניסטי, לא מודל AI חי. הוא רשאי רק לחזור על הממצאים שלמעלה, ומפנה לכל אחד מהם.',
  'assist.explain.basedOn': 'מבוסס על: {refs}',
  'assist.explain.unexplained': 'הממצא הזה לא הוסבר; ראו את הממצא עצמו.',
  'assist.explain.declined': 'הספק נמנע מלהסביר את הממצא הזה: {reason}.',
  'assist.explain.declined.insufficient_evidence': 'אין די ראיות',
  'assist.explain.declined.out_of_scope': 'מחוץ למה שהוא רשאי להסביר',
  'assist.accounting': 'ספק {provider} ‏({model}): {tokens} טוקנים (הערכה), {cost}, {ms} ms',
  'assist.error.unavailable': 'לא הוגדר ספק הסברים. הממצאים שלמעלה מלאים.',
  'assist.error.rate_limited': 'יותר מדי ניתוחים בדקה האחרונה. נסו שוב בעוד {seconds} s.',
  'assist.error.busy': 'ניתוח כבר מתבצע.',
  'assist.error.timeout': 'ההסבר נמשך זמן רב מדי ונעצר. הממצאים שלמעלה מלאים.',
  'assist.error.cancelled': 'ההסבר בוטל.',
  'assist.error.invalid_response':
    'ההסבר נדחה כי לא התאים לממצאים ולראיות שלהם. הממצאים שלמעלה מלאים.',
  'assist.error.provider_error': 'ספק ההסברים נכשל. הממצאים שלמעלה מלאים.',
  'assist.error.context_too_large': 'הפרויקט גדול מכדי לנתח אותו בבת אחת. דבר לא נשלח לשום מקום.',
  'assist.severity.error': 'שגיאה',
  'assist.severity.warning': 'אזהרה',
  'assist.severity.info': 'הערה',
  'assist.certainty.verified': 'נקבע על ידי הסימולטור',
  'assist.certainty.conservative': 'בדיקת עורך (עשויה להחמיץ מקרים, לעולם אינה ממציאה אותם)',
  'assist.certainty.indeterminate': 'לא נקבע',
  'assist.family.floating_input': 'כניסה בלי רמה מוגדרת',
  'assist.family.connection': 'חיבור',
  'assist.family.supply': 'ספק כוח',
  'assist.family.current_limit': 'זרם גבוה מדי',
  'assist.family.rating': 'מחוץ לדירוג של הרכיב',
  'assist.family.gpio_drive': 'עומס יתר על פין של ESP32',
  'assist.family.gpio_drive.board': 'עומס יתר על פין של הלוח',
  'assist.family.i2c': 'תקשורת I2C',
  'assist.family.logic': 'רכיב לוגי',
  'assist.family.capability': 'לא נתמך בסימולטור',
  'assist.family.build': 'בנייה',
  'assist.family.runtime': 'הרצה',
  'assist.family.model_limit': 'גבול המודל',
  'assist.family.analysis': 'ניתוח',
  'assist.analysis.analysis.no_operating_point':
    'המעגל אינו רץ, ולכן אין תוצאה חשמלית לבדוק מול הדירוגים.',
  'assist.analysis.analysis.unknown_values':
    'לסימולטור אין ערך מבוסס עבור חלק מהגדלים ({subjects}). שום דבר לא מונח עבורם.',
  'assist.analysis.analysis.no_issue_found':
    'הבדיקות של הסימולטור אינן מדווחות דבר עבור הפרויקט הזה. אין בכך הוכחה שהמעגל נכון: הופעלו רק הבדיקות האלה.',
  'assist.analysis.build.not_current': 'התוכנית לא נבנתה בגרסתה הנוכחית.',
  'assist.analysis.build.failed': 'הבנייה האחרונה נכשלה בלי אבחון עם מיקום.',
  'assist.analysis.capability.unsupported_feature':
    'התוכנית משתמשת ב-{feature}, שהסימולטור אינו ממדל.',
  'assist.analysis.capability.runtime_missing':
    'התוכנית צריכה את יכולת זמן הריצה {feature}, שהפריסה הזו אינה מכריזה עליה.',
  'assist.action.heading': 'מה אפשר לעשות',
  'assist.action.add_pull_resistor':
    'תנו לכניסה רמה מוגדרת: נגד Pull-down ל-GND (או Pull-up ל-3.3 V) על הפין הזה.',
  'assist.action.connect_terminal': 'חברו את ההדק שצוין, או הסירו את הרכיב אם אינו נחוץ.',
  'assist.action.fix_wire_overlap':
    'הזיזו את החוט או את הרכיב כך שהחוט לא יעבור מעל הדק שאינו מחובר אליו.',
  'assist.action.connect_ground': 'חברו את המעגל ל-GND (נקודת הייחוס) ולספק.',
  'assist.action.remove_short': 'הסירו את החוט או החיבור שמקשר בין שתי הרמות.',
  'assist.action.add_load': 'חברו עומס בין ה-+ וה-− של הספק.',
  'assist.action.increase_series_resistance':
    'הגבילו את הזרם: נגד טורי גדול יותר (או מתח ספק נמוך יותר), ואז הריצו שוב כדי לבדוק.',
  'assist.action.reduce_stress': 'הורידו את המתח, הזרם או ההספק על הרכיב עד שיהיה בתוך הדירוג שלו.',
  'assist.action.lower_i2c_clock': 'הורידו את שעון ה-I2C למהירות המדורגת של הרכיב או מתחתיה.',
  'assist.action.write_only_display': 'אל תקראו מהתצוגה: המודול המדומה מאפשר כתיבה בלבד.',
  'assist.action.remove_unsupported_feature':
    'הסירו או החליפו את היכולת שאינה נתמכת; ראו ביכולות מה הסימולטור מריץ.',
  'assist.action.fix_compile_error': 'פתחו את הקובץ שצוין בשורה הזו ותקנו את הקוד, ואז בנו שוב.',
  'assist.action.build_program': 'בנו את התוכנית לפני שמריצים אותה.',
  'assist.action.run_simulation': 'הריצו את הסימולציה, ואז נתחו שוב לקבלת ממצאים חשמליים.',
  'assist.action.use_supported_value': 'בחרו ערך שבו הרכיב מיוצר (המפקח מציג אותם).',
  'assist.action.review_supply':
    'בדקו איך הספקים מחוברים: ספק מעבדה כאן אינו יכול לקלוט זרם או לחלוק מוצא עם ספק אחר.',
  'assist.action.drive_defined_level':
    'ודאו שהכניסה תמיד ברמת LOW או HIGH מוגדרת בזמן שהתוכנית קוראת אותה.',
  'assist.action.retry_later': 'זו אינה תקלה במעגל שלכם. נסו להריץ שוב מאוחר יותר.',
  'assist.limit.heading': 'גבולות הממצא',
  'assist.limit.static_analysis':
    'נמצא מקריאת השרטוט והקוד לפני ההרצה; פינים שמצוינים בדרכים אחרות עלולים להיות מוחמצים.',
  'assist.limit.dc_only': 'מצב יציב DC בלבד: מעברי מיתוג ותזמון אינם מדומים.',
  'assist.limit.datasheet_limit': 'הושווה לערך מגיליון הנתונים שהסימולטור משתמש בו עבור הרכיב.',
  'assist.limit.operating_range': 'מחוץ לתחום ההפעלה המוגדר, וזה כשלעצמו אינו גבול נזק.',
  'assist.limit.extrapolated':
    'הערך מעבר למה שהמודל מאפיין, ולכן אינו מוצג כמספר; המצב עצמו אמיתי.',
  'assist.limit.no_operating_point': 'בלי הרצה אי אפשר לבדוק דירוגים ורמות.',
  'assist.limit.scope_limited': 'הופעלו רק הבדיקות של המוצר עצמו.',
  'assist.limit.model_unknown': 'לסימולטור אין כאן ערך מבוסס והוא אינו מניח אחד.',
  'assist.limit.not_a_circuit_fault': 'מצב של השירות, לא תכונה של המעגל.',
  'assist.limit.unmodelled_behaviour': 'הסימולטור אינו ממדל את ההתנהגות הזו, ולכן אינו מנחש אותה.',
  'assist.evidence.heading': 'ראיות',
  'assist.evidence.check': 'בדיקת מעגל',
  'assist.evidence.solver': 'המנוע החשמלי',
  'assist.evidence.rating': 'בדיקת דירוג',
  'assist.evidence.result': 'תוצאה מחושבת',
  'assist.evidence.pin': 'תוצאת פין של ESP32',
  'assist.evidence.pin.board': 'תוצאת פין של הלוח',
  'assist.evidence.net': 'מתח רשת',
  'assist.evidence.build': 'בנייה',
  'assist.evidence.code': 'קטע קוד',
  'assist.evidence.failure': 'הרצה',
  'assist.evidence.observed': 'דיווח הקושחה',
  'assist.evidence.program': 'תוכנית',
  'assist.evidence.capabilities': 'יכולות הסימולטור',
  'assist.evidence.unknown': 'לא נקבע',
  'assist.mock.summary.errors':
    'הסימולטור מצא בעיות שעוצרות את ההרצה או פוסלות אותה. התחילו בשגיאות; כל אחת מוסברת למטה עם הראיות שעליהן היא נשענת.',
  'assist.mock.summary.warnings':
    'דבר אינו עוצר את ההרצה, אבל הסימולטור סימן מצבים שהם כנראה טעויות.',
  'assist.mock.summary.clear': 'במה שהסימולטור בדק אין מה לתקן. אין בכך הוכחה שהמעגל נכון.',
  'assist.mock.gpio.input_floating':
    'התוכנית קוראת את {pins} ככניסה דיגיטלית, אבל כשהמתג פתוח דבר אינו מחזיק את הפין ברמה כלשהי. ESP32 אמיתי קורא אז רעש, ולכן הסימולטור מסרב לבחור עבורו HIGH או LOW.',
  'assist.mock.gpio.input_unconnected':
    'התוכנית קוראת את {pins}, אבל דבר אינו מחובר לפין הזה. לכניסה לא מחוברת אין רמה מוגדרת ב-ESP32 אמיתי.',
  'assist.mock.gpio.input_undefined':
    'בזמן ההרצה התוכנית קראה את {pins} ברגע שבו לכניסה לא הייתה רמה מוגדרת, ולכן ההרצה נעצרה שם במקום להמציא ערך.',
  'assist.mock.gpio.sensor_level_undefined':
    'האות של החיישן היה מביא את {pins} בין ספי ה-LOW וה-HIGH של ה-ESP32, שם השבב אינו מבטיח שום קריאה, ולכן ההרצה נעצרה.',
  'assist.mock.gpio.sensor_level_undefined.board':
    'האות של החיישן היה מביא את פין {pins} בין ספי ה-LOW וה-HIGH של הלוח, שם המיקרו-בקר אינו מבטיח שום קריאה, ולכן ההרצה נעצרה.',
  'assist.mock.current.led_overcurrent':
    'התוצאה החשמלית מעבירה דרך {components} זרם גבוה מהמקסימום בגיליון הנתונים, {limit}. נורית אמיתית שמוזנת כך מתחממת ונכשלת; הסיבה הרגילה היא נגד טורי חסר או קטן מדי.',
  'assist.mock.current.part_overcurrent':
    'התוצאה החשמלית מעבירה דרך {components} זרם גבוה מהמקסימום בגיליון הנתונים, {limit}.',
  'assist.mock.gpio.drive_current':
    'פין של ESP32 ‏({pins}) היה צריך לספק זרם גבוה ממה שגיליון הנתונים מתיר לפין ({limit}). משהו על הפין הזה צורך יותר מדי, בדרך כלל נורית בלי נגד.',
  'assist.mock.gpio.drive_current.board':
    'פין של הלוח ‏({pins}) היה צריך להעביר זרם גבוה ממה שגיליון הנתונים מתיר לפין ({limit}). משהו על הפין הזה צורך יותר מדי, בדרך כלל נורית בלי נגד.',
  'assist.mock.i2c.clock_exceeded':
    'התוכנית מפעילה את אפיק ה-I2C מהר יותר ממה ש-{components} מדורג לו, ולכן הסימולטור אינו טוען שההעברה עובדת.',
  'assist.mock.build.compile_error':
    'המהדר נעצר ב-{file}, שורה {line}. התוכנית לא יכולה לרוץ עד שהשורה הזו תתוקן.',
  'assist.mock.capability.unsupported_feature':
    'התוכנית משתמשת ב-{feature}, שהסימולטור אינו ממדל, ולכן אינו יכול להריץ אותה ביושר.',
  'assist.mock.family.floating_input': 'לכניסה כאן אין רמה מוגדרת, ולכן הסימולטור אינו בוחר רמה.',
  'assist.mock.family.connection': 'בשרטוט יש בעיית חיבור: {components}.',
  'assist.mock.family.supply': 'האופן שבו הספק מחובר מונע תוצאה תקפה ({components}).',
  'assist.mock.family.current_limit': 'רכיב נושא זרם גבוה ממה שגיליון הנתונים מתיר ({components}).',
  'assist.mock.family.rating': 'רכיב פועל מחוץ לדירוג שבגיליון הנתונים שלו ({components}).',
  'assist.mock.family.gpio_drive': 'פין של ESP32 מופעל מעבר למה שגיליון הנתונים מתיר ({pins}).',
  'assist.mock.family.gpio_drive.board':
    'פין של הלוח מופעל מעבר למה שגיליון הנתונים מתיר ({pins}).',
  'assist.mock.family.i2c': 'פעולת I2C מחוץ למה שהרכיב המדומה תומך בו ({components}).',
  'assist.mock.family.logic':
    'רכיב לוגי משמש במצב שבו גיליון הנתונים שלו אינו מבטיח התנהגות ({components}).',
  'assist.mock.family.capability':
    'הפרויקט משתמש במשהו שהסימולטור אינו ממדל, ולכן הוא נדחה במקום שינוחש.',
  'assist.mock.family.build': 'הבנייה לא הפיקה תוכנית להרצה.',
  'assist.mock.family.runtime': 'ההרצה הסתיימה מסיבה שמחוץ למעגל; זו אינה תקלה בתכנון שלכם.',
  'assist.mock.family.model_limit': 'המנוע החשמלי לא הצליח לקבוע כאן תוצאה; דבר אינו מנוחש.',
  'assist.mock.family.analysis': 'זו הערה על מה שהניתוח יכול היה לבדוק ומה לא.',
  'assist.mock.family.floating_input.indeterminate':
    'לא ניתן היה לקבוע אם לכניסה הזו יש רמה מוגדרת.',
  'assist.mock.family.model_limit.indeterminate':
    'המנוע החשמלי לא הצליח לקבוע כאן תוצאה, ומנפה התקלות אינו מנחש אחת.',
  'assist.mock.family.analysis.indeterminate':
    'חלק מהערכים לא נקבעו, ולכן לא מוסקת עליהם שום מסקנה.',

  // Sprint 23B: extended feedback and the owner's administration.
  'report.title.bug': 'דיווח על בעיה',
  'report.title.component': 'בקשה ל[[component]] חדש',
  'report.title.feature': 'הצעה לשיפור',
  'report.title.general': 'שליחת משוב',
  'report.kind.legend': 'מה תרצו לשלוח?',
  'report.intro.bug': 'ספרו לנו מה השתבש. תיאור קצר של מה שעשיתם ומה ציפיתם שיקרה עוזר יותר מכול.',
  'report.intro.component': 'ספרו לנו איזה [[component]] אתם צריכים ומה הייתם בונים איתו.',
  'report.intro.feature': 'ספרו לנו מה ישפר את TBI Lab עבורכם, ולמה.',
  'report.intro.general': 'כל מה שתרצו שנדע: מה עובד, מה לא, ומה הייתם משנים.',
  'report.description.label.bug': 'מה קרה?',
  'report.description.label.component': 'מה הוא צריך לעשות, ואיך תשתמשו בו?',
  'report.description.label.feature': 'ההצעה שלכם',
  'report.description.label.general': 'המשוב שלכם',
  'report.component.label': 'שם ה[[component]] (לא חובה)',
  'report.problem.componentTooLong': 'קצרו את השם ל־{max} תווים לכל היותר.',
  'report.problem.messageRequired': 'כתבו את ההודעה שלכם.',
  'report.context.label': 'צירוף פרטים טכניים',
  'report.context.detail':
    'גרסת סביבת הריצה, סוג המכשיר (מחשב, טאבלט או אחר) והמזהה של הפרויקט הפתוח. לעולם לא תוכן הפרויקט.',
  'report.disclosure.context':
    'אם „צירוף פרטים טכניים” מסומן (הוא מסומן כברירת מחדל): גרסת סביבת הריצה, סוג המכשיר (מחשב, טאבלט או אחר) ומזהה הפרויקט הפתוח (לא תוכנו).',
  'status.feedback': 'משוב',
  'status.admin': 'ניהול',

  // חיווט במקלדת (A11Y-002): הכרזות ותוויות פינים.
  'kbwire.pins':
    '{component}: {count} פינים, כעת ב-{pin}. מקשי החצים מעבירים בין פינים, Enter מתחיל חוט, Escape יוצא.',
  'kbwire.pinLabel.free': '{component}, פין {pin}, לא מחובר',
  'kbwire.pinLabel.connectedOne': '{component}, פין {pin}, מחובר לחוט אחד',
  'kbwire.pinLabel.connected': '{component}, פין {pin}, מחובר ל-{n} חוטים',
  'kbwire.start': 'התחלת חוט מ-{pin}. Tab או החצים בוחרים יעד, Enter מחבר, Escape מבטל.',
  'kbwire.candidate': '{pin}, {n} מתוך {total}, במרחק {distance} משבצות רשת{hint}',
  'kbwire.hint.ground_supply': '. אזהרה: מחבר אדמה (GND) לספק מתח',
  'kbwire.hint.supply_supply': '. אזהרה: מחבר שני ספקי מתח',
  'kbwire.done': 'חובר {from} אל {to}',
  'kbwire.cancel': 'החיווט בוטל. לא נוסף חוט.',
  'kbwire.refused': 'אי אפשר לחבר: {reason}',
  'kbwire.reason.same_endpoint': 'שני הקצוות באותה נקודה',
  'kbwire.reason.other': 'הפעולה נדחתה',
  'kbwire.reason.wire_unchanged': 'הקצה כבר מחובר לשם',
  'kbwire.reason.duplicate_wire': 'חוט אחר כבר מחבר בין שתי הנקודות האלה',
  'kbwire.repick.noWire': 'לא נבחר חוט. בחרו חוט עם {prev} או {next}, ואז לחצו {key}.',
  'kbwire.repick.ends':
    'חוט {n}: {from} אל {to}. בחרו את הקצה להזזה: {k1} לקצה הראשון, {k2} לשני, או {tab} ואז {enter}. {escape} מבטל.',
  'kbwire.repick.end': 'קצה {k}: {end}. {enter} בוחר בו.',
  'kbwire.repick.start':
    'מזיזים את קצה {k}, כעת ב-{end}. {tab} בוחר יעד חדש, {enter} מחבר מחדש, {escape} מבטל.',
  'kbwire.repick.noTargets': 'אין פין אחר שאפשר להעביר אליו את קצה {k}.',
  'kbwire.repick.done': 'חוט {n} חובר מחדש: {from} אל {to}',
  'kbwire.repick.cancel': 'בחירה מחדש בוטלה. חוט {n} לא השתנה.',
  'kbwire.repick.stale': 'הבחירה מחדש בוטלה כי המעגל או הבחירה השתנו.',
  'kbwire.running': 'חיווט אינו זמין בזמן שהסימולציה רצה. עצרו את הסימולציה תחילה.',
  'kbwire.noTargets': 'אין פין אחר לחבר אליו את {pin}.',
  'kbwire.wireSelected': 'חוט {n} מתוך {total}: {from} אל {to}.{hint}',
  'kbwire.wireSelected.hint':
    ' מקש {delete} מסיר אותו, מקש {key} מזיז קצה, מקש {escape} מבטל בחירה.',
  'kbwire.wireDeleteRefused':
    'אי אפשר להסיר את החוט: העריכה אינה זמינה (הסימולציה רצה או שהפרויקט לקריאה בלבד).',
  'kbwire.wireRemoved': 'החוט הוסר: {from} אל {to}',
  'kbwire.wireCleared': 'בחירת החוט בוטלה',
  'kbwire.noWires': 'אין חוטים.',
  'kbwire.endJunction': 'צומת {id}',
  // BETA-G3: the connection announcer's summary (a single wire is named by the kbwire keys).
  'connchange.partAdded': '{id} נוסף',
  'connchange.partsRemoved': 'רכיבים שהוסרו: {n}',
  'connchange.partsAdded': 'רכיבים שנוספו: {n}',
  'connchange.removed': 'חיבורים שהוסרו: {n}',
  'connchange.added': 'חיבורים שנוספו: {n}',
  'connchange.changed': 'חיבורים ששונו: {n}',
  'connchange.rearranged': 'החיבורים השתנו',
  'kbwire.target.junction': 'צומת קיים {id}',
  'kbwire.target.wire': 'נקודה על חוט {n} ({from} אל {to})',
  'kbwire.list.title': 'חוטים',
  'kbwire.list.empty': 'עדיין אין חוטים. חברו שני פינים כדי להוסיף חוט.',
  'kbwire.list.item': 'חוט {n}: {from} אל {to}',
  'kbwire.list.selected': 'חוט {n} נבחר',
  'kbwire.list.name': 'חוט {n}',

  // TBI-005: מה קוד MicroPython נתמך (נוצר מ־runtime/builder/pyContract.ts).
  'mpy.support.button': 'תמיכה ב־MicroPython',
  'mpy.support.title': 'תמיכה ב־MicroPython ב־TBI Lab',
  'mpy.support.intro':
    'איזה קוד MicroPython יכול לרוץ על ה־ESP32 המדומה, ומה נדחה בשמו. הרשימה נוצרת מחוזה התמיכה, ולכן היא תואמת למה שבנייה והרצה עושות בפועל.',
  'mpy.support.close': 'סגירה',
  'mpy.support.section.supported': 'נתמך',
  'mpy.support.section.refused': 'נדחה',
  'mpy.support.section.unknown': 'לא מאומת',
  'mpy.support.status.supported': 'נתמך',
  'mpy.support.status.refused': 'נדחה',
  'mpy.support.status.unknown': 'לא מאומת',
  'mpy.support.at.build': 'נבדק בבנייה',
  'mpy.support.at.session': 'נבדק כשהסשן מתחיל',
  'mpy.support.at.run': 'נבדק בזמן ההרצה',
  'mpy.support.refusal': 'מדווח בשם',
  'mpy.contract.gpio_output.note':
    'הפין מניע את המעגל (ערבויות V_OH/V_OL של ESP32); פין שנושא עומס אמיתי נבדק מול הדירוגים שלו',
  'mpy.contract.gpio_input.note':
    'הרמה שהמעגל נותן לפין (V_IH/V_IL); קריאה מפין לא מוגדר או לא מחובר מסיימת את ההרצה בשמה (בכל הרגיסטרים, ספרינט 25)',
  'mpy.contract.gpio_internal_pull.note':
    'התנגדות ה־pull הפנימית לא מאופיינת בסימולציה: השתמשו בנגד אמיתי במעגל',
  'mpy.contract.gpio_drive_strength.note': 'עוצמות ההינע לא מאופיינות',
  'mpy.contract.signal_drive.note':
    'מניע את הפין כמו Pin (הפוך כשמבקשים); קריאה חזרה דרך Signal.value() לא מזוהה לפין על ידי ניתוח הבנייה, ולכן ההרצה עוקבת אחרי כל הפינים ונדחית בקריאה כל עוד פין כלשהו לא מחובר (כשל סגור)',
  'mpy.contract.pwm.note':
    'LEDC במהירות גבוהה: העומס רואה את הממוצע (מחזור עבודה × נקודת העבודה ב־HIGH); מצב מהירות נמוכה, רזולוציות אחרות או הגדרה מחדש מהירה מדי מסיימים את ההרצה בשמם (⁦pwm_unsupported_mode⁩, ⁦pwm_rate_exceeded⁩); מחזור עבודה 0 לתוך עומס נדחה',
  'mpy.contract.irq_edge.note':
    'פסיקות קצה נמסרות על ידי Runtime v5 לפי הסדר; השהיה של עד פרוסת אמולטור אחת (הליבות רצות בתורות)',
  'mpy.contract.irq_level.note':
    'פסיקות רמה, NMI,‏ SDIO והתעוררות משינה לא מדומות; נדחות בכתיבה לרגיסטר, לפני שהמטפל מופעל (ל־MicroPython 1.29 אין קבועי ⁦IRQ_*_LEVEL⁩; סוג רמה מספרי כן מגיע)',
  'mpy.contract.timing.note':
    'זמן סימולציה; דטרמיניסטי (שתי הרצות נותנות אותו תמלול ואותו רצף חשמלי)',
  'mpy.contract.pulse_timing.note':
    'מודד פולס על כניסה לפי הקצוות שהמעגל נותן לה (למשל הד של HC-SR04): בתוך ‎±2 µs‎ במדידה, עד ‎≈ 13 µs‎ איחור בתוך המרווח של הליבה האחרת (חוזה התזמון, כמו pulseIn); ‎−2‎ כשלא מתחיל פולס בתוך הזמן הקצוב, ‎−1‎ כשהוא לא מסתיים; המדידה מתחילה מהקריאה אם הפין כבר ברמה',
  'mpy.contract.dht22.note':
    'מנהל ההתקן של הקושחה מול מודל DHT22: כל מסגרת מדויקת מ־‎−40‎ עד ‎80 °C‎ ומ־0 עד 100 %RH; קריאה בלי מענה (אין חיישן, או בתוך 2 שניות תקופת האיסוף של החיישן) מעלה ⁦OSError(ETIMEDOUT)⁩ אחרי 268 ms של המנהל; בלי נגד pull-up ההרצה נדחית בשמה (⁦gpio_input_undefined⁩); המחלקה DHT11 לא מאומתת (אין רכיב DHT11)',
  'mpy.contract.i2c.note':
    'ארגומנטים מילוליים על פס 0 (GPIO22/21) עד 100 kHz, כתיבות לגב ה־LCD המדומה; השעון שהוגדר נבדק גם בכל START',
  'mpy.contract.i2c_frequency.note': 'מהיר ממה שגב PCF8574 מדורג לו (100 kHz)',
  'mpy.contract.i2c_read.note': 'אף רכיב מדומה לא עונה על אלה',
  'mpy.contract.soft_i2c.note': 'I2C בהקפצת סיביות לא מאומת על ה־runtime',
  'mpy.contract.adc.note':
    'ה־ADC מסוג SAR באמולטור מקריס את האורח ואין פונקציית תמסורת מאופיינת; נדחה בגישה, לפני שערך כלשהו מגיע לתוכנית (בלי Guru Meditation)',
  'mpy.contract.dac.note': 'לא מדומה',
  'mpy.contract.spi.note': 'לא מדומה',
  'mpy.contract.touch.note': 'חישה קיבולית לא מדומה',
  'mpy.contract.timer.note': 'פסיקות טיימר חומרה לא מדומות (השתמשו ב־⁦time.sleep_ms⁩ או ב־ticks)',
  'mpy.contract.uart.note': 'UART0 הוא מוניטור הטורי; UART אחרים לא מדומים',
  'mpy.contract.rtc.note': 'לא מדומה',
  'mpy.contract.cpu_frequency.note':
    'שעון מופחת תוקע את האמולטור, שעון מוגבר לא ניתן לזיהוי בזמן ריצה; קריאת ⁦machine.freq()⁩ מותרת',
  'mpy.contract.sleep_modes.note': 'לא מדומה',
  'mpy.contract.restart.note': 'הפעלה מחדש של השבב כולו לא נתמכת ב־V1',
  'mpy.contract.dynamic_access.note': 'ניתוח הבנייה קורא שמות כתובים בלבד (ספרינט 28 L7, כשל סגור)',
  'mpy.contract.serial_input.note':
    'לסשן אין נתיב קלט טורי (מוניטור הטורי מציג פלט בלבד): התוכנית הייתה מחכה לנצח',
  'mpy.contract.network.note':
    'אין רשת או רדיו בסימולטור (וגם לא מתוך ארגז החול של הקומפילציה או ההרצה)',
  // TBI-020 slice 4: Help panel (the guide text itself is docs/product/USER-GUIDE.*.md).
  'guide.open': 'עזרה ומדריך למשתמש',
  'guide.title': 'מדריך למשתמש',
  'guide.close': 'סגירה',
  'guide.contents': 'תוכן העניינים',
  'guide.shortcuts': 'קיצורי מקלדת',
  'guide.textRegion': 'טקסט המדריך',
  'guide.intro': 'בתוכן העניינים אפשר לקפוץ לפרק. מקש Esc סוגר את החלון.',

  // TBI-020 slice 2: keyboard shortcuts dialog (app/src/ui/shortcuts.ts).
  'shortcuts.open': 'קיצורי מקלדת',
  'shortcuts.title': 'קיצורי מקלדת',
  'shortcuts.intro':
    'המקשים שפועלים ב-TBI Lab. Esc חוזר צעד אחד אחורה. מקשי אותיות פועלים לפי מקום המקש ולא לפי האות שעליו, ולכן הם פועלים גם בפריסת מקלדת עברית.',
  'shortcuts.close': 'סגירה',
  'shortcuts.col.keys': 'מקשים',
  'shortcuts.col.action': 'מה זה עושה',
  'shortcuts.col.when': 'מתי',
  'shortcuts.or': 'או',
  'shortcuts.scope.global': 'בכל מקום',
  'shortcuts.scope.circuit': 'תצוגת המעגל',
  'shortcuts.scope.wiring': 'חיווט במקלדת',
  'shortcuts.scope.schematic': 'תצוגת סכמה',
  'shortcuts.scope.view3d': 'תצוגת תלת־ממד',
  'shortcuts.scope.menus': 'לשוניות, תפריטים וחלונות',
  'shortcuts.scope.editor': 'עורך הקוד',
  'shortcut.undo.action': 'ביטול שינוי אחרון בפרויקט',
  'shortcut.undo.when': 'בכל מקום מלבד שדות טקסט',
  'shortcut.redo.action': 'שחזור השינוי שבוטל',
  'shortcut.redo.when': 'בכל מקום מלבד שדות טקסט',
  'shortcut.help.action': 'פתיחת רשימת קיצורי המקלדת הזאת',
  'shortcut.help.when': 'לא בזמן הקלדה בשדה או בעורך הקוד',
  'shortcut.cancelPlace.action': 'ביטול הנחת רכיב',
  'shortcut.cancelPlace.when': 'כשרכיב מהפלטה מוכן להנחה',
  'shortcut.partEnter.action':
    'פעולה על הרכיב שבמיקוד: [[toggleSwitch]] או חיישן תנועה משנים מצב; [[pushButton]] בזמן ריצה מוחזק עד לשחרור המקש; כל רכיב אחר, [[pushButton]] כשהסימולציה עצורה, או מתג או חיישן בפרויקט לקריאה בלבד, נבחרים, וההגדרות שלהם בחלונית המאפיינים',
  'shortcut.partEnter.when':
    'רכיב במיקוד; בלי Shift, ‏Ctrl/Cmd או Alt; לא בזמן הנחת רכיב, חיווט במקלדת, בחירה של כמה פריטים (אז Enter מוסיף או מסיר את הרכיב) או כשכלי נקודת המדידה פעיל (אז Enter מודד)',
  'shortcut.pinMode.action': 'התחלת חיווט מהרכיב הממוקד: בחירת אחד הפינים שלו',
  'shortcut.pinMode.when':
    'רכיב ממוקד; לא בזמן הרצה; לא כשכלי נקודת המדידה פעיל (אז W רק מגיע לפינים למדידה)',
  'shortcut.wireSelect.action': 'בחירת החוט הקודם או הבא; קצותיו מוקראים',
  'shortcut.wireSelect.when': 'תצוגת המעגל, לא במצב פינים',
  'shortcut.wireRepick.action':
    'בחירה מחדש של קצה אחד בחוט הנבחר (בוחרים את הקצה ואז את הפין החדש)',
  'shortcut.wireRepick.when': 'חוט נבחר; לא בזמן הרצה ולא לקריאה בלבד',
  'shortcut.probePlace.action':
    'הצבת [[probe]] על הרכיב הממוקד (זרם), על פין או על החוט הנבחר (מתח); במצב מדידה W מגיע לפינים גם בזמן הרצה; מתגים ולחצנים נמדדים ולא מופעלים',
  'shortcut.probePlace.when': 'כלי נקודת המדידה פעיל; לא לקריאה בלבד',
  'shortcut.escStep.action': 'חזרה צעד אחד אחורה: מצב מדידה, רכיב מוכן, מצב ציור, ואז ניקוי הבחירה',
  'shortcut.escStep.when': 'תצוגת המעגל',
  'shortcut.delete.action': 'מחיקת הרכיבים, החוטים או הצמתים הנבחרים',
  'shortcut.delete.when': 'יש בחירה; לא בדוגמה לקריאה בלבד',
  'shortcut.selectToggle.action':
    'הוספת הרכיב שבמיקוד לבחירה, או הסרתו (הלחיצה הראשונה מפעילה בחירה של כמה פריטים; אחריה גם Enter פועל)',
  'shortcut.selectToggle.when': 'רכיב במיקוד; לא לקריאה בלבד',
  'shortcut.selectAll.action': 'בחירת כל הרכיבים, החוטים והצמתים',
  'shortcut.selectAll.when': 'תצוגת המעגל במיקוד; לא לקריאה בלבד',
  'shortcut.rotate.action': 'סיבוב הרכיבים הנבחרים',
  'shortcut.rotate.when': 'יש רכיבים נבחרים; לא לקריאה בלבד',
  'shortcut.moveSelection.action': 'הזזת הבחירה צעד רשת אחד (עם Shift, חמישה צעדים)',
  'shortcut.moveSelection.when': 'יש בחירה; לא לקריאה בלבד',
  'shortcut.panView.action': 'הזזת התצוגה (עם Shift, מהר יותר)',
  'shortcut.panView.when': 'אין בחירה, או שהדוגמה לקריאה בלבד',
  'shortcut.zoomIn.action': 'הגדלה',
  'shortcut.zoomIn.when': 'תצוגת המעגל',
  'shortcut.zoomOut.action': 'הקטנה',
  'shortcut.zoomOut.when': 'תצוגת המעגל',
  'shortcut.fit.action': 'התאמת כל המעגל לתצוגה (המקש במקום של F בכל פריסת מקלדת)',
  'shortcut.fit.when': 'תצוגת המעגל',
  'shortcut.toggleSwitch.action': 'הפעלה או כיבוי של מתג או חיישן תנועה, או החזקת [[pushButton]]',
  'shortcut.toggleSwitch.when':
    'הרכיב במיקוד; שינוי מצב דורש פרויקט שאינו לקריאה בלבד, החזקה דורשת סימולציה רצה; לא בזמן חיווט במקלדת, או כשכלי נקודת המדידה פעיל (אז Space מודד את הרכיב)',
  'shortcut.pinNext.action': 'הפין הבא ברכיב',
  'shortcut.pinNext.when': 'מצב פינים',
  'shortcut.pinPrev.action': 'הפין הקודם ברכיב',
  'shortcut.pinPrev.when': 'מצב פינים',
  'shortcut.wireStart.action': 'התחלת חוט מהפין הזה',
  'shortcut.wireStart.when': 'מצב פינים; לא כשכלי נקודת המדידה פעיל (אז Enter מודד את הפין)',
  'shortcut.targetCycle.action':
    'מעבר בין יעדים אפשריים: פינים, צמתים ונקודות על חוטים (Tab נשאר כאן בכוונה)',
  'shortcut.targetCycle.when': 'בזמן בחירת סוף החוט',
  'shortcut.repickEnd.action':
    'בחירת הקצה להזזה: 1 הקצה הראשון, 2 השני; או מעבר בין הקצוות במקשי החצים או ב-Tab וב-Shift + Tab, ו-Enter בוחר',
  'shortcut.repickEnd.when': 'אחרי E, בזמן בחירת הקצה',
  'shortcut.wireConnect.action': 'חיבור החוט ליעד שנבחר',
  'shortcut.wireConnect.when': 'בזמן בחירת סוף החוט',
  'shortcut.wireCancel.action':
    'ביטול; המיקוד חוזר לרכיב (בבחירה מחדש של קצה חוט הוא נשאר על הקנבס)',
  'shortcut.wireCancel.when': 'מצב פינים או חיווט',
  'shortcut.schematicSelect.action': 'בחירת הסמל או המודול',
  'shortcut.schematicSelect.when': 'סמל ממוקד',
  'shortcut.panSchematic.action': 'הזזת התצוגה (לא מתהפך בעברית)',
  'shortcut.panSchematic.when': 'השרטוט או אחד הסמלים שבו ממוקד',
  'shortcut.zoomSchematic.action': 'הגדלה או הקטנה',
  'shortcut.zoomSchematic.when': 'השרטוט או אחד הסמלים שבו ממוקד',
  'shortcut.fitSchematic.action': 'התאמת כל המעגל לתצוגה',
  'shortcut.fitSchematic.when': 'השרטוט או אחד הסמלים שבו ממוקד',
  'shortcut.rotate3d.action': 'סיבוב התצוגה ב-22.5 מעלות (לא מתהפך בעברית)',
  'shortcut.rotate3d.when': 'תצוגת התלת־ממד ממוקדת',
  'shortcut.tilt3d.action': 'הגבהה או הנמכה של נקודת המבט ב-15 מעלות',
  'shortcut.tilt3d.when': 'תצוגת התלת־ממד ממוקדת',
  'shortcut.pan3d.action': 'הזזת התצוגה',
  'shortcut.pan3d.when': 'תצוגת התלת־ממד ממוקדת',
  'shortcut.zoom3d.action': 'הגדלה או הקטנה',
  'shortcut.zoom3d.when': 'תצוגת התלת־ממד ממוקדת',
  'shortcut.reset3d.action': 'איפוס המצלמה',
  'shortcut.reset3d.when': 'תצוגת התלת־ממד ממוקדת',
  'shortcut.toggle3d.action': 'הפעלת מתג נבחר, או החזקת לחצן',
  'shortcut.toggle3d.when':
    'תצוגת התלת־ממד; מתג או לחצן נבחרים; הסימולציה רצה; שינוי מצב דורש פרויקט שאינו לקריאה בלבד',
  'shortcut.layersClose.action': 'סגירת לוח השכבות; המיקוד חוזר ללחצן שלו',
  'shortcut.layersClose.when': 'לוח השכבות פתוח',
  'shortcut.tabsMove.action': 'לשונית התצוגה הקודמת או הבאה (בכיוון הקריאה)',
  'shortcut.tabsMove.when': 'לשונית תצוגה ממוקדת',
  'shortcut.menuOpen.action': 'פתיחת התפריט וממוקדת בפריט הראשון',
  'shortcut.menuOpen.when': 'כפתור התפריט ממוקד',
  'shortcut.menuMove.action': 'מעבר בין פריטי התפריט (בצורה מעגלית)',
  'shortcut.menuMove.when': 'התפריט פתוח',
  'shortcut.menuClose.action': 'סגירת התפריט; המיקוד חוזר לכפתור שלו',
  'shortcut.menuClose.when': 'התפריט פתוח',
  'shortcut.dialogClose.action': 'סגירת החלון; המיקוד חוזר למקום שבו היית',
  'shortcut.dialogClose.when': 'חלון פתוח',
  'shortcut.editorTab.action': 'הוספת שני רווחים',
  'shortcut.editorTab.when': 'עורך הקוד; מצב Tab הוא הזחה (ברירת המחדל); לא לקריאה בלבד',
  'shortcut.editorLeave.action': 'הפסקת לכידת Tab: ה-Tab הבא מעביר את המיקוד אל מחוץ לעורך',
  'shortcut.editorLeave.when': 'עורך הקוד',
  'shortcut.editorBack.action': 'מעביר תמיד את המיקוד אחורה, אל מחוץ לעורך',
  'shortcut.editorBack.when': 'עורך הקוד',
  'shortcut.editorMode.action': 'החלפת Tab בין הזחה להעברת מיקוד; נשמר בדפדפן הזה',
  'shortcut.editorMode.when': 'עורך הקוד (Ctrl בלבד; Cmd לא פועל כאן)',

  // TBI-019 component guides (G1). First-draft Hebrew: the owner reviews it before any tester sees it.
  'compguide.led-resistor.title': 'נורית LED ונגד',
  'compguide.led-resistor.what.heading': 'מה הרכיב עושה',
  'compguide.led-resistor.what.body':
    'נורית LED מעבירה זרם בכיוון אחד בלבד, והמתח עליה כמעט לא משתנה כשהזרם משתנה. בגלל זה צריך נגד בטור כדי לקבוע את הזרם.',
  'compguide.led-resistor.behaviour.heading': 'איך הוא מתנהג',
  'compguide.led-resistor.behaviour.items.1':
    'אנחנו מחברים נגד של {r} בטור לנורית, על ספק של {supply}. הסימולטור מייצב את הנורית על {v} ועל {i}.',
  'compguide.led-resistor.behaviour.items.2':
    'על הנגד נופל {rv}. המתח שנופל עליו ועוד המתח על הנורית שווים למתח הספק.',
  'compguide.led-resistor.behaviour.items.3':
    'מודל הנורית מעוגן לערך מגיליון הנתונים: {anchorV} ב-{anchorI}.',
  'compguide.led-resistor.behaviour.items.4':
    'במודל מוגדרים הערכים המרביים המוחלטים האלה: זרם קדמי {maxI}, מתח הפוך {maxRev}, הספק {maxP}. מעל ערך כזה האפליקציה מציגה אזהרה, והיא אף פעם לא משנה את התוצאה.',
  'compguide.led-resistor.circuit.heading': 'המעגל',
  'compguide.led-resistor.circuit.body':
    'ספק מתח למעבדה, נגד, נורית LED אדומה ואדמה (GND), מחוברים בלולאה אחת. פותחים אותו במעבדה ורואים את המעגל האמיתי.',
  'compguide.led-resistor.tryit.heading': 'נסו בעצמכם',
  'compguide.led-resistor.tryit.action': 'שנו את ערך הנגד ל-{rTry} והפעילו את המעגל.',
  'compguide.led-resistor.tryit.expect':
    'זרם הנורית עולה ל-{iAfter}, מעל הערך המרבי של {maxI}, ולכן האפליקציה מציגה אזהרת עומס יתר.',
  'compguide.led-resistor.limits.heading': 'מה המודל לא כולל',
  'compguide.led-resistor.limits.body':
    'הנורית היא רכיב נומינלי: אין סחיפה עם הטמפרטורה, והמודל שלה מתועד לתחום זרם מוגבל.',

  // TBI-019 G3: לחצן ופוטנציומטר.
  'compguide.button.title': 'לחצן',
  'compguide.button.what.heading': 'מה הרכיב עושה',
  'compguide.button.what.body':
    '[[pushButton]] רגעי הוא מתג שסגור רק כל עוד לוחצים עליו. כשלא לוחצים הוא פתוח, ולא עובר דרכו זרם. כשמשחררים אותו הוא חוזר להיות פתוח.',
  'compguide.button.behaviour.heading': 'איך הוא מתנהג',
  'compguide.button.behaviour.items.1':
    'במעגל הדוגמה ה[[pushButton]] בטור לנגד של {r} ולנורית, על ספק של {supply}. כשלא לוחצים הוא פתוח: זרם הנורית הוא {iOff}, וכל מתח הספק, {swOpenV}, נופל על ה[[pushButton]].',
  'compguide.button.behaviour.items.2':
    'כשלוחצים, ה[[pushButton]] מתנהג כמוליך אידיאלי: המתח עליו הוא {swClosedV}, וזרם הנורית עולה ל-{iOn}, כשהמתח על הנורית הוא {vOn}.',
  'compguide.button.behaviour.items.3':
    'הלחיצה היא קלט בזמן הרצה בלבד. היא אינה נשמרת בפרויקט ואינה משנה אותו.',
  'compguide.button.circuit.heading': 'המעגל',
  'compguide.button.circuit.body':
    'ספק מתח למעבדה, לחצן, נגד, נורית LED ואדמה (GND), מחוברים בלולאה אחת. פותחים אותו במעבדה ורואים את המעגל האמיתי.',
  'compguide.button.tryit.heading': 'נסו בעצמכם',
  'compguide.button.tryit.action':
    'פתחו את הדוגמה, לחצו על „הרצה” ואז החזיקו את הלחצן לחוץ, או העבירו אליו פוקוס והחזיקו רווח.',
  'compguide.button.tryit.expect':
    'כל עוד הלחצן לחוץ הנורית דולקת וזרמה {iOn}. כשמשחררים אותו הזרם חוזר ל-{iOff}.',
  'compguide.button.limits.heading': 'מה המודל לא כולל',
  'compguide.button.limits.body':
    'הלחצן במודל הוא מגע אידיאלי: אין לו התנגדות מגע, אין קפיצות מגע (bounce), ואין ערכים מרביים שמגבילים את הזרם או את המתח עליו.',
  'compguide.potentiometer.title': 'פוטנציומטר',
  'compguide.potentiometer.what.heading': 'מה הרכיב עושה',
  'compguide.potentiometer.what.body':
    '[[potentiometer]] הוא מסלול התנגדות עם שני קצוות, A ו-B, ועם [[wiper]] שנוגע במסלול בנקודה שאפשר להזיז. המיקום של ה[[wiper]] קובע איזה חלק מההתנגדות נמצא בין A ל-[[wiper]], ואיזה חלק בין ה[[wiper]] ל-B.',
  'compguide.potentiometer.behaviour.heading': 'איך הוא מתנהג',
  'compguide.potentiometer.behaviour.items.1':
    'במעגל הדוגמה המסלול הוא {rTotal} בסך הכול, קצה A מחובר ל-GND וקצה B ל-{supply}. כך הרכיב עובד כמחלק מתח.',
  'compguide.potentiometer.behaviour.items.2':
    'כש[[wiper]] נמצא ב-{pos} מהמסלול, המתח עליו הוא {vWiper}: מתח הספק כפול חלק המסלול שמ-A עד ה[[wiper]].',
  'compguide.potentiometer.behaviour.items.3':
    'אם מחברים רק קצה אחד ואת ה[[wiper]], הרכיב הוא נגד משתנה. כך הוא מחובר בדוגמה "עמעם LED עם פוטנציומטר".',
  'compguide.potentiometer.circuit.heading': 'המעגל',
  'compguide.potentiometer.circuit.body':
    'ספק מתח למעבדה ו[[potentiometer]] שקצותיו על המתח של הספק ועל אדמה (GND). פותחים אותו במעבדה, מזיזים את מחוון המיקום ורואים את המתח ב[[wiper]].',
  'compguide.potentiometer.tryit.heading': 'נסו בעצמכם',
  'compguide.potentiometer.tryit.action':
    'פתחו את הדוגמה, הריצו, והזיזו את מחוון המיקום ל-{posTry}.',
  'compguide.potentiometer.tryit.expect': 'המתח ב[[wiper]] יורד ל-{vWiperAfter}.',
  'compguide.potentiometer.limits.heading': 'מה המודל לא כולל',
  'compguide.potentiometer.limits.body':
    'המודל הוא רכיב נומינלי עם מסלול אידיאלי: בקצוות המסלול ה[[wiper]] הוא מגע אידיאלי, בלי ההתנגדות השארית שגיליון הנתונים מתיר, בלי סטיית ערך, ובלי התנגדות מגע של ה[[wiper]]. מיקום ה[[wiper]] הוא חלק המסלול החשמלי ולא זווית הציר.',

  // TBI-019 G2: חלונית המדריך ונקודות הכניסה אליה.
  'guidepanel.home.heading': 'מדריכי רכיבים',
  'guidepanel.home.intro': 'שיעורים קצרים על רכיב אחד, עם מעגל עובד לפתיחה.',
  'guidepanel.inspector.link': 'מדריך: {title}',
  'guidepanel.panel.minutes': 'כ-{n} דקות',
  'guidepanel.panel.close': 'סגירת המדריך',
  'guidepanel.panel.loading': 'טוענים את ערכי המדריך.',
  'guidepanel.panel.valuesUnavailable': 'לא ניתן היה לחשב כאן חלק מהערכים, ולכן הם מוצגים כמקף.',
  'guidepanel.panel.expected': 'מה אמור לקרות:',
  'guidepanel.panel.openExample': 'פתיחת הדוגמה',
  'guidepanel.panel.exampleOpened': 'הדוגמה נפתחה במעבדה כפרויקט חדש.',
  'guidepanel.panel.exampleFailed': 'לא ניתן היה לפתוח את הדוגמה.',
  'guidepanel.panel.copyHint':
    'כבר פתחת את המעגל הזה בביקור הנוכחי. אפשר לחזור לעותק שלך או להתחיל עותק חדש.',
  'guidepanel.panel.goBack': 'חזרה לעותק שלי',
  'guidepanel.panel.freshCopy': 'יצירת עותק חדש',
  'guidepanel.panel.wentBack': 'חזרת לעותק שלך של הדוגמה.',
  'guidepanel.panel.copyMissing': 'העותק שלך לא נמצא, ולכן נוצר עותק חדש.',

  // Admin app design §3: shared with the TBI Lab Admin app (packages/admin-client), unchanged.
  ...adminMessagesHe,
};
