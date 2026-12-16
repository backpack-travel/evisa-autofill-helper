// Anonymized Form Schema Mapper (Local Heuristic + Zero-PII DeepSeek / Gemini API)
// IMPORTANT: Zero personal data is ever sent to any external API.
// The mapper ONLY inspects empty page field labels/names/options and returns profile keys.

export const PROFILE_SCHEMA_KEYS = [
  { key: 'surname', desc: 'Family name / Last name / Surname / Primer Apellido' },
  { key: 'firstName', desc: 'First name only (when Middle Name is a separate field) / Primer Nombre' },
  { key: 'middleName', desc: 'Middle name / patronymic (optional separate field) / Segundo Nombre' },
  { key: 'givenNames', desc: 'Given name(s) / Other names / First + middle names combined' },
  { key: 'fullName', desc: 'Full name as in passport in a single field' },
  { key: 'salutation', desc: 'Title / Salutation (MR, MRS, MISS, MS)' },
  { key: 'passportType', desc: 'Passport / travel document type (e.g. ORDINARY PASSPORT)' },
  { key: 'passportNumber', desc: 'Passport / travel document number (including re-enter passport number)' },
  { key: 'nationality', desc: 'Nationality / Citizenship country' },
  { key: 'issuingCountry', desc: 'Passport issuing country / country of issue' },
  { key: 'birthDate', desc: 'Date of birth (including re-enter DOB)' },
  { key: 'sex', desc: 'Sex / Gender (M/F, Male/Female, Masculino/Femenino)' },
  { key: 'expiryDate', desc: 'Passport date of expiry / valid until' },
  { key: 'issueDate', desc: 'Passport date of issue' },
  { key: 'birthCountry', desc: 'Country or region of birth (separate from city of birth)' },
  { key: 'birthPlace', desc: 'Place / City of birth' },
  { key: 'email', desc: 'Applicant email address (including re-enter email)' },
  { key: 'phoneCountryCode', desc: 'Telephone international dialing country code (e.g. +7, +34, +1)' },
  { key: 'phoneLocalNumber', desc: 'Mobile / telephone local number without country code' },
  { key: 'phone', desc: 'Applicant full phone / mobile number' },
  { key: 'residenceAddress', desc: 'Home / residential street address' },
  { key: 'occupation', desc: 'Occupation / profession / job title' },
  { key: 'employerName', desc: 'Employer / company / school name' },
  { key: 'maritalStatus', desc: 'Marital status (Single, Married, etc.)' },
  { key: 'fatherName', desc: "Father's full name (asked on India/Middle East visas)" },
  { key: 'motherName', desc: "Mother's full name (asked on India/Middle East visas)" },
  { key: 'arrivalDate', desc: 'Intended / expected date of arrival / entry' },
  { key: 'departureDate', desc: 'Intended date of departure / exit / return' },
  { key: 'lengthOfStayDays', desc: 'Proposed length / duration of stay in days (derived from arrival & departure dates)' },
  { key: 'purposeOfVisit', desc: 'Purpose of visit / travel (e.g. Tourism, Business)' },
  { key: 'accommodationType', desc: 'Accommodation type (e.g. Hotel, Resort, Casa renta)' },
  { key: 'hotelName', desc: 'Hotel / host / accommodation name' },
  { key: 'hotelAddress', desc: 'Hotel / accommodation address in destination country' },
  { key: 'hotelPhone', desc: 'Hotel / accommodation / host telephone number' },
  { key: 'flightNumber', desc: 'Arrival flight / vessel number' },
  { key: 'airlineName', desc: 'Airline / carrier / vessel name' },
  { key: 'travelMode', desc: 'Mode of travel / transport (Air, Land, Sea)' },
  { key: 'destinationCity', desc: 'Destination city / port of entry / arrival airport' },
  { key: 'departureCity', desc: 'Port / city of departure / last city of embarkation' },
  { key: 'departureCountry', desc: 'Country of embarkation / residence / last 14 days country before arrival' },
  { key: 'passportScanFile', desc: 'File upload input (<input type="file">) specifically for passport bio page / passport scan image' },
  { key: 'bookingDocFile', desc: 'File upload input (<input type="file">) for hotel reservation / flight ticket / travel itinerary PDF' },
];

// Sensitive / legal / security / health / customs / CAPTCHA / airline payment & upsell fields — NEVER auto-filled
const SAFETY_BLOCK_RE = /(?:captcha|please\s+enter\s+above\s+text|please\s+type\s+the\s+characters|c[úu]al\s+es\s+el\s+c[óo]digo|\bcodigo\b|verify[\s_-]?code|verification[\s_-]?code|verify\s+you\s+are\s+human|\bhuman\b|security[\s_-]?(code|question|answer)|password|credit[\s_-]?card|debit[\s_-]?card|card[\s_-]?(number|num|no\.?|holder|expir)|cardholder|\bcvv\b|\bcvc\b|\biban\b|billing[\s_-]?addr|promo[\s_-]?code|voucher|coupon|gift[\s_-]?card|номер[\s_-]?карты|промокод|ваучер|insurance|travel[\s_-]?protect|baggage|luggage|extra[\s_-]?bag|checked[\s_-]?bag|seat[\s_-]?(select|assign|pref)|priority[\s_-]?board|fast[\s_-]?track|lounge|in[\s_-]?flight[\s_-]?meal|special[\s_-]?meal|flexi?[\s_-]?ticket|carbon[\s_-]?offset|sms[\s_-]?(alert|notif)|whatsapp[\s_-]?notif|страховк|багаж|выбор[\s_-]?места|приоритет|питание|смс[\s_-]?уведомл|frequent[\s_-]?flyer|loyalty|miles[\s_-]?(number|card|id)|bonus[\s_-]?(card|number|program)|aeroflot[\s_-]?bonus|miles[\s_-]?&[\s_-]?smiles|ffp[\s_-]?num|(?<![А-Яа-яЁё])мил[ьия](?![А-Яа-яЁё])|бонусн|карта[\s_-]?лояльност|\bpnr\b|booking[\s_-]?(ref|code)|reservation[\s_-]?code|номер[\s_-]?брони|newsletter|marketing|special[\s_-]?offers|receive[\s_-]?emails|подписаться|рассылк|declar|agree|estoy\s+de\s+acuerdo|terms|criminal|arrest|convict|deport|refused\s+entry|terroris|asylum|congo|yellow\s+fever|ebola|mpox|monkeypox|quarantine|fever|cough|shortness\s+of\s+breath|vomiting|diarrhea|dizziness|symptom|s[íi]ntomas|cuestionario|paisesvisitados|pa[íi]ses\s+visitados|countries\s+visited\s+in\s+the\s+last|aduana|customs|health\s+status|different\s+name|have\s+you\s+ever|valid\s+residence\s+visa|currently\s+in\s+[a-z]+\s+with|multiple\s+entry\s+visa|read\s+the\s+instructions|confirm\s+the\s+above\s+information|child\s+information\s+in\s+parent|reddep|qn1|qn2|qn3|\bq1\b|\bq2\b|\bq3\b|day\s+unknown|month\s+unknown|faxno|fax\s+number|passportnumbersrch|select_language|site[\s_-]?search)/i;

// Ordered from most specific to most general (covers all 14 languages: ru, en, de, es, fr, it, pt, tr, ar, fa, hi, zh, ja, ko)
const HEURISTIC_RULES = [
  // Full name MUST come before surname/givenNames (e.g. SGAC "Full Name" has placeholder "Given name followed by Surname"!)
  { key: 'fullName', re: /(?<![A-Za-zА-Яа-яЁё])(full[\s_-]?name|name\s+as\s+in\s+passport|gate_name|applicant[\s_-]?name|nombre[\s_-]?completo|vollst[äa]ndiger[\s_-]?name|nom[\s_-]?complet|nome[\s_-]?completo|tam[\s_-]?ad|фио)|الاسم\s+الكامل|نام\s+و\s+نام\s+خانوادگی|पूरा\s+नाम|全名|氏名|성명/i },
  // Split names (14 languages + Cuba Spanish + TDAC/Cambodia/Sri Lanka/India + Airlines/OTAs)
  { key: 'surname', re: /(?<![A-Za-zА-Яа-яЁё])(surname|last[\s_-]?name|family[\s_-]?name|primer[\s_-]?apellido|apellidos?|nachname|familienname|nom[\s_-]?de[\s_-]?famille|cognome|sobrenome|soyad[ıi]?|lname|familiya|фамили)|اسم\s+العائلة|اللقب|نام\s+خانوادگی|उपनाम|姓氏?|(?<![가-힣])성(?![가-힣명])/i },
  { key: 'middleName', re: /(?<![A-Za-zА-Яа-яЁё])(middle[\s_-]?(name|initial)|segundo[\s_-]?nombre|zweiter[\s_-]?vorname|mname|patronymic|отчество|второе[\s_-]?имя)|الاسم\s+الأوسط|نام\s+میانی|मध्य\s+नाम|中间名|ミドルネーム|중간\s*이름/i },
  { key: 'givenNames', re: /(?<![A-Za-zА-Яа-яЁё])(given[\s_-]?names?|other[\s/]+given[\s_-]?names?|othernames|nombres|vornamen|pr[ée]noms)/i },
  { key: 'firstName', re: /(?<![A-Za-zА-Яа-яЁё])(first[\s_-]?name|primer[\s_-]?nombre|vorname|pr[ée]nom|(?<!(?:hotel|airline|company|host|employer|father|mother)[\s_-])(?:nombre|nome)(?!\s*(?:de\s+la|del|do|da|di|hotel|aerol|empresa|compa))|ad[ıi]|fname|forename|имя)(?![A-Za-zА-Яа-яЁё])|الاسم\s+الأول|(?<![\u0600-\u06FF])نام(?![\u0600-\u06FF]|\s+(?:خانوادگی|پدر|مادر|هتل))|(?<![\u0900-\u097F])नाम(?![\u0900-\u097F])|名字|(?<![一-龯])名(?![一-龯称])|이름/i },
  { key: 'salutation', re: /(?<![A-Za-zА-Яа-яЁё])(salutation|pax[\s_-]?title|gender[\s_-]?title|^title\b|\btitle\s*\*?|mr\s*\/\s*m(?:r?s)|anrede|tratamiento|civilit[ée]|titolo|обращение|титул)|اللقب\s+الشخصي|عنوان|敬称|호칭/i },

  // Passport / travel document fields (14 languages)
  { key: 'passportType', re: /(?<![A-Za-zА-Яа-яЁё])(passport[\s_-]?type|type[\s_-]?of[\s_-]?travel[\s_-]?document|travel[\s_-]?document[\s_-]?type|ppt_type_id|document[\s_-]?type|doc[\s_-]?type|passart|reisepassart|tipo[\s_-]?de[\s_-]?pasaporte|type[\s_-]?de[\s_-]?passeport|tipo[\s_-]?di[\s_-]?passaporto|tipo[\s_-]?de[\s_-]?passaporte|pasaport[\s_-]?t[üu]r[üu]|тип[\s_-]?паспорт|тип[\s_-]?документа|вид[\s_-]?документа)|نوع\s+جواز\s+السفر|نوع\s+گذرنامه|पासपोर्ट\s+प्रकार|护照类型|旅券の種類|パスポートの種類|여권\s*종류/i },
  { key: 'passportNumber', re: /(?<![A-Za-zА-Яа-яЁё])(passport[\s_-]?(no\.?|num|number)|re[\s_-]?enter(?:ed)?[\s_-]?passport[\s_-]?(no\.?|num|number)|passportno|\bpassno\b|gate_passport|n[úu]mero[\s_-]?de[\s_-]?pasaporte|pasaporte|num[ée]ro[\s_-]?de[\s_-]?passeport|numero[\s_-]?di[\s_-]?passaporto|n[úu]mero[\s_-]?do[\s_-]?passaporte|pasaport[\s_-]?numaras[ıi]?|travel[\s_-]?doc(?:ument)?[\s_-]?(no\.?|num|number)|doc(?:ument)?[\s_-]?(no\.?|num|number)|ppt[\s_-]?no|reisepassnummer|passnummer|номер[\s_-]?паспорт|серия[\s_-]?и[\s_-]?номер|номер[\s_-]?документа)|رقم\s+جواز\s+السفر|شماره\s+گذرنامه|पासपोर्ट\s+नंबर|पासपोर्ट\s+संख्या|护照号码|パスポート番号|旅券番号|여권\s*번호/i },
  { key: 'issuingCountry', re: /(?<![A-Za-zА-Яа-яЁё])(passport[\s_-]?issued?[\s_-]?country|document[\s_-]?issu(?:ing|e|ed)[\s_-]?(?:country|state|nation)|issu(ing|e|ed)[\s_-]?(country|state|authority|nation)|country[\s_-]?of[\s_-]?(?:issue|document)|ausstellungsland|pa[íi]s[\s_-]?de[\s_-]?emisi[óo]n|pays[\s_-]?de[\s_-]?d[ée]livrance|paese[\s_-]?di[\s_-]?rilascio|pa[íi]s[\s_-]?emissor|veren[\s_-]?[üu]lke|страна[\s_-]?выдачи)|بلد\s+الإصدار|کشور\s+صادرکننده|जारी\s+करने\s+वाला\s+देश|签发国|発行国|발급\s*국가/i },
  { key: 'nationality', re: /(?<![A-Za-zА-Яа-яЁё])(nationalit|citizenship|nat[\s_-]?cd|ciudadan[íi]a|nacionalidad|nationalit[ée]|nazionalit[àa]|nacionalidade|staatsangeh[öo]rigkeit|uyruk|uyru[ğg]u|gate_nationality|passport[\s_-]?holding[\s_-]?country|country[\s_-]?of[\s_-]?passport|гражданств|страна[\s/]*регион)|الجنسية|ملیت|राष्ट्रीयता|नागरिकता|国籍|국적/i },

  // Dates (must run before generic country/place rules when label is "Date of Birth" / "Date of Passport Expiry"!)
  { key: 'birthDate', re: /(?<![A-Za-zА-Яа-яЁё])(date[\s_-]?of[\s_-]?birth|birth[\s_-]?(?:date|day|month|year)|birthday|geburtsdatum|date[\s_-]?de[\s_-]?naissance|data[\s_-]?di[\s_-]?nascita|data[\s_-]?de[\s_-]?nascimento|do[ğg]um[\s_-]?tarihi|re[\s_-]?enter(?:ed)?[\s_-]?date[\s_-]?of[\s_-]?birth|reenteredbdate|\bbdate\b|\bdob\b|fecha[\s_-]?de[\s_-]?nacimiento|дата[\s_-]?рождени)|تاريخ\s+الميلاد|تاریخ\s+تولد|जन्म\s+तिथि|出生日期|生年月日|생년월일/i },
  { key: 'expiryDate', re: /(?<![A-Za-zА-Яа-яЁё])(date[\s_-]?of[\s_-]?passport[\s_-]?expir|passport[\s_-]?expir|document[\s_-]?expir|passexpdte|exp[\s_-]?dte|expir(?:y|ation)[\s_-]?(?:date|day|month|year)?|valid[\s_-]?(until|thru|through|to)|g[üu]ltig[\s_-]?bis|ablaufdatum|fecha[\s_-]?de[\s_-]?(?:caducidad|vencimiento|expiraci[óo]n)|date[\s_-]?d['’]?expiration|data[\s_-]?di[\s_-]?scadenza|data[\s_-]?de[\s_-]?validade|ge[çc]erlilik[\s_-]?tarihi|\bpedate\b|\bdoe\b|срок[\s_-]?действи|действителен[\s_-]?до|годен[\s_-]?до)|تاريخ\s+الانتهاء|تاریخ\s+انقضا|समाप्ति\s+तिथि|有效期至|有効期間満了日|만료일/i },
  { key: 'issueDate', re: /(?<![A-Za-zА-Яа-яЁё])(date[\s_-]?of[\s_-]?issue|passport[\s_-]?issued?[\s_-]?date|issue[\s_-]?date|ausstellungsdatum|fecha[\s_-]?de[\s_-]?emisi[óo]n|date[\s_-]?de[\s_-]?d[ée]livrance|data[\s_-]?di[\s_-]?rilascio|data[\s_-]?de[\s_-]?emiss[ãa]o|verili[şs][\s_-]?tarihi|\bpidate\b|\bdoi\b|дата[\s_-]?выдачи)|تاريخ\s+الإصدار|تاریخ\s+صدور|जारी\s+तिथि|签发日期|発行日|발급일/i },
  { key: 'arrivalDate', re: /(?<![A-Za-zА-Яа-яЁё])(intended[\s_-]?arrival[\s_-]?date|expected[\s_-]?date[\s_-]?of[\s_-]?arrival|date[\s_-]?of[\s_-]?arrival|arrival[\s_-]?date|entry[\s_-]?date|check[\s_-]?in|einreisedatum|ankunftsdatum|fecha[\s_-]?de[\s_-]?(?:arribo|llegada|entrada)|fechaarribo|date[\s_-]?d['’]?arriv[ée]e|data[\s_-]?di[\s_-]?arrivo|data[\s_-]?de[\s_-]?chegada|var[ıi][şs][\s_-]?tarihi|\biadate\b|journeydate|jouryney_id|дата[\s_-]?прил|дата[\s_-]?въезд)|تاريخ\s+الوصول|تاریخ\s+ورود|आगमन\s+तिथि|抵达日期|入境日期|到着日|도착일/i },
  { key: 'departureDate', re: /(?<![A-Za-zА-Яа-яЁё])(date[\s_-]?of[\s_-]?departure|departure[\s_-]?date|exit[\s_-]?date|return[\s_-]?date|check[\s_-]?out|ausreisedatum|abreisedatum|fecha[\s_-]?de[\s_-]?salida|date[\s_-]?de[\s_-]?d[ée]part|data[\s_-]?di[\s_-]?partenza|data[\s_-]?de[\s_-]?sa[íi]da|ayr[ıi]l[ıi][şs][\s_-]?tarihi|дата[\s_-]?выл|дата[\s_-]?выезд)|تاريخ\s+المغادرة|تاریخ\s+خروج|प्रस्थान\s+तिथि|离境日期|出発日|출발일/i },

  // Birth country vs birth place
  { key: 'birthCountry', re: /(?<![A-Za-zА-Яа-яЁё])(country[\s_-]?(or[\s_-]?region[\s_-]?)?of[\s_-]?birth|country\/place[\s_-]?of[\s_-]?birth|birthcountry|\bconbirth\b|geburtsland|pa[íi]s[\s_-]?de[\s_-]?nacimiento|pays[\s_-]?de[\s_-]?naissance|страна[\s_-]?рождени)|بلد\s+الميلاد|کشور\s+تولد|जन्म\s+देश|出生国家|出生国|출생\s*국가/i },
  { key: 'birthPlace', re: /(?<![A-Za-zА-Яа-яЁё])(place[\s_-]?of[\s_-]?birth|birth[\s_-]?place|city[\s_-]?of[\s_-]?birth|\bpob\b|geburtsort|lugar[\s_-]?de[\s_-]?nacimiento|lieu[\s_-]?de[\s_-]?naissance|luogo[\s_-]?di[\s_-]?nascita|local[\s_-]?de[\s_-]?nascimento|do[ğg]um[\s_-]?yeri|место[\s_-]?рождени)|مكان\s+الميلاد|محل\s+تولد|जन्म\s+स्थान|出生地|出生地点|출생지/i },

  // Sex / Gender
  { key: 'sex', re: /(?<![A-Za-zА-Яа-яЁё])(sex|sexo|sexe|sesso|gender|g[ée]nero|geschlecht|cinsiyet|пол)(?![A-Za-zА-Яа-яЁё])|الجنس|جنسیت|लिंग|性别|性別|성별/i },

  // Contacts & split phone (14 languages)
  { key: 'email', re: /(?<![A-Za-zА-Яа-яЁё])(re[\s_-]?enter[\s_-]?e-?mail|confirm[\s_-]?e-?mail|e-?mail|correo|email_re|e-?posta|электронн.*почт)|البريد\s+الإلكتروني|ایمیل|ईमेल|电子邮箱|邮箱|メールアドレス|이메일/i },
  { key: 'hotelPhone', re: /(?<![A-Za-zА-Яа-яЁё])((hotel|accommodation|host)[\s_-]?(phone|tel(ephone)?|contact[\s_-]?no)|телефон[\s_-]?отел)/i },
  { key: 'phoneCountryCode', re: /(?<![A-Za-zА-Яа-яЁё])(country[\s_-]?code|dial(?:ing)?[\s_-]?code|isd[\s_-]?code|idd[\s_-]?code|код[\s_-]?страны)/i },
  { key: 'phone', re: /(?<![A-Za-zА-Яа-яЁё])(phone|mobile|tel(ephone)?|telephon|tel[ée]fono|t[ée]l[ée]phone|telefono|telefone|telefon|contact[\s_-]?no|телефон)|الهاتف|رقم\s+الهاتف|تلفن|फ़ोन|फोन|电话|手机|電話番号|전화번호/i },

  // Extra personal fields (India / Middle East / Schengen)
  { key: 'fatherName', re: /(?<![A-Za-zА-Яа-яЁё])(father'?s?[\s_-]?name|имя[\s_-]?отца)|اسم\s+الأب|نام\s+پدر|पिता\s+का\s+नाम|父亲姓名|父の氏名|아버지\s*성명/i },
  { key: 'motherName', re: /(?<![A-Za-zА-Яа-яЁё])(mother'?s?[\s_-]?name|имя[\s_-]?матери)|اسم\s+الأم|نام\s+مادر|माता\s+का\s+नाम|母亲姓名|母の氏名|어머니\s*성명/i },
  { key: 'maritalStatus', re: /(?<![A-Za-zА-Яа-яЁё])(marital[\s_-]?status|familienstand|estado[\s_-]?civil|[ée]tat[\s_-]?civil|medeni[\s_-]?hal|семейное[\s_-]?положени)|الحالة\s+الاجتماعية|وضعیت\s+تأهل|वैवाहिक\s+स्थिति|婚姻状况|婚姻状況|결혼\s*여부/i },
  { key: 'employerName', re: /(?<![A-Za-zА-Яа-яЁё])(employer[\s_-]?name|company[\s_-]?name|name[\s_-]?of[\s_-]?employer|arbeitgeber|empresa|employeur|работодател)/i },
  { key: 'occupation', re: /(?<![A-Za-zА-Яа-яЁё])(occupation|profession|job[\s_-]?title|employment|beruf|ocupaci[óo]n|profesi[óo]n|professione|profiss[ãa]o|meslek|професси|должност)|المهنة|شغل|व्यवसाय|职业|職業|직업/i },

  // Departure country / Country of residence / Embarkation (TDAC, SGAC, Cuba, Sri Lanka, Kenya, Malaysia MDAC)
  { key: 'departureCountry', re: /(?<![A-Za-zА-Яа-яЁё])(country[\s_-]?(\/[\s_-]?territory[\s_-]?)?(or[\s_-]?region[\s_-]?)?of[\s_-]?(embark|depart|origin|board|residence)|pa[íi]s[\s_-]?de[\s_-]?residencia|pa[íi]s[\s_-]?origen|\borig\b|\bembark\b|place[\s_-]?of[\s_-]?residence[\s_-]?in[\s_-]?home|where[\s_-]?you[\s_-]?have[\s_-]?been[\s_-]?during[\s_-]?last|fromdeparture|embarkation[\s_-]?country|country[\s_-]?where[\s_-]?you[\s_-]?boarded|last[\s_-]?country|departing[\s_-]?from|adcountry|страна[\s_-]?вылет|страна[\s_-]?проживан|откуда[\s_-]?прибы)/i },
  { key: 'departureCity', re: /(?<![A-Za-zА-Яа-яЁё])(initial[\s_-]?port[\s_-]?of[\s_-]?embarkation|port[\s_-]?of[\s_-]?departure|next[\s_-]?city|port[\s_-]?of[\s_-]?disembarkation|last[\s_-]?city|city[\s_-]?of[\s_-]?embarkation|city[\s/]*(?:state|province)[\s_-]?of[\s_-]?residence|\bdepcity\b|город[\s_-]?вылет|город[\s_-]?проживан)/i },

  // Flight & Trip (14 languages)
  { key: 'lengthOfStayDays', re: /(?<![A-Za-zА-Яа-яЁё])(proposed[\s_-]?length[\s_-]?of[\s_-]?stay|length[\s_-]?of[\s_-]?stay|duration[\s_-]?of[\s_-]?stay|days[\s_-]?of[\s_-]?stay|number[\s_-]?of[\s_-]?(?:days|nights)|intended[\s_-]?stay[\s_-]?#?[\s_-]?nights?|stay[\s_-]?(?:days|nights)|how[\s_-]?many[\s_-]?(?:days|nights))/i },
  { key: 'flightNumber', re: /(?<![A-Za-zА-Яа-яЁё])(flight[\s/]*(?:vessel[\s/]*)?(?:transportation[\s/]*)?(no\.?|num|number)|flightno|vessel[\s_-]?nm|customtransportnumber|vehicle[\s_-]?identification[\s_-]?number|flugnummer|n[úu]mero[\s_-]?de[\s_-]?vuelo|numerovuelo|\bvuelo\b|num[ée]ro[\s_-]?de[\s_-]?vol|numero[\s_-]?volo|n[úu]mero[\s_-]?do[\s_-]?voo|u[çc]u[şs][\s_-]?numaras[ıi]?|номер[\s_-]?рейса|авиарейс)|رقم\s+الرحلة|شماره\s+پرواز|फ़्लाइट\s+नंबर|航班号|便名|항공편/i },
  { key: 'airlineName', re: /(?<![A-Za-zА-Яа-яЁё])(airline|carrier[\s_-]?name|fluggesellschaft|nombre[\s_-]?de[\s_-]?la[\s_-]?aerol[íi]nea|aerol[íi]nea|compagnie[\s_-]?a[ée]rienne|havayolu|\baer\b|авиакомпани)|شركة\s+الطيران|شرکت\s+هواپیمایی|एयरलाइन|航空公司|航空会社|항공사/i },
  { key: 'travelMode', re: /(?<![A-Za-zА-Яа-яЁё])(mode[\s_-]?of[\s_-]?(?:travel|transport|arrival|entry)|travel[\s_-]?mode|transport[\s_-]?mode|\btrvlmode\b|arrival[\s_-]?mode|medio[\s_-]?de[\s_-]?transporte|способ[\s_-]?(?:прибыт|въезд)|вид[\s_-]?транспорт)/i },
  { key: 'purposeOfVisit', re: /(?<![A-Za-zА-Яа-яЁё])(purpose|puofvisit|evisa[\s_-]?purpose|visiting[\s_-]?india[\s_-]?for|selectvisa|visa[\s_-]?type|reisezweck|zweck[\s_-]?der[\s_-]?reise|motivo[\s_-]?del?[\s_-]?viaje|motivoviaje|motif[\s_-]?du[\s_-]?voyage|motivo[\s_-]?del[\s_-]?viaggio|motivo[\s_-]?da[\s_-]?viagem|seyahat[\s_-]?amac[ıi]?|reason[\s_-]?for[\s_-]?(travel|visit)|цель[\s_-]?поездк)|الغرض\s+من\s+الزيارة|هدف\s+از\s+سفر|यात्रा\s+का\s+उद्देश्य|入境事由|访问目的|渡航目的|방문\s*목적/i },
  { key: 'destinationCity', re: /(?<![A-Za-zА-Яа-яЁё])(port[\s_-]?of[\s_-]?(entry|arrival)|border[\s_-]?gate|bordergate|punto[\s_-]?de[\s_-]?entrada|\bdes\b|missioncode|arrival[\s_-]?airport|destination[\s_-]?city|city[\s_-]?of[\s_-]?stay|аэропорт[\s_-]?прил|город[\s_-]?(?:прибыт|въезд)|кпп[\s_-]?въезд)/i },

  // Hotel & Residence Addresses (14 languages)
  { key: 'accommodationType', re: /(?<![A-Za-zА-Яа-яЁё])(accommodation[\s_-]?type|type[\s_-]?of[\s_-]?accommodation|accommodation[\s_-]?of[\s_-]?stay|lugar[\s_-]?de[\s_-]?alojamiento|tipolugar|тип[\s_-]?жилья)/i },
  { key: 'hotelName', re: /(?<![A-Za-zА-Яа-яЁё])(hotel[\s_-]?name|accommodation[\s_-]?name|host[\s_-]?name|hotelname|nombre[\s_-]?del[\s_-]?hotel|nom[\s_-]?de[\s_-]?l['’]?h[ôo]tel|nome[\s_-]?hotel|otel[\s_-]?ad[ıi]?|\bhot\b|название[\s_-]?отел)|اسم\s+الفندق|نام\s+هتل|होटल\s+का\s+नाम|酒店名称|ホテル名|호텔명/i },
  { key: 'hotelPostalCode', re: /(?<![A-Za-zА-Яа-яЁё])(accommodation[\s_-]?post[\s_-]?code|hotel[\s_-]?post[\s_-]?code|post[\s_-]?code|postal[\s_-]?code|zip[\s_-]?code|почтовый[\s_-]?индекс)/i },
  { key: 'hotelAddress', re: /(?<![A-Za-zА-Яа-яЁё])(hotel[\s_-]?addr|accommodation[\s_-]?addr|customaccommodationaddress|india[\s_-]?address|destination[\s_-]?address|local[\s_-]?address|address[\s_-]?in[\s_-]?(country|destination|sri[\s_-]?lanka|thailand|vietnam|indonesia|singapore|malaysia|india|cambodia|cuba)|addinsl|^direcci[óo]n\b|адрес[\s_-]?отел)/i },
  { key: 'residenceAddress', re: /(?<![A-Za-zА-Яа-яЁё])(home[\s_-]?addr|residen(ce|tial)[\s_-]?addr|permanent[\s_-]?addr|address[\s_-]?line[\s_-]?1|\baddone\b|адрес[\s_-]?проживан)/i },
];

function detectDatePart(field) {
  // Never classify a full-date input (e.g. name="dob_dd_mm_yyyy" or placeholder="DD/MM/YYYY") as a single split part!
  const fullCheck = `${field.placeholder || ''} ${field.name || ''} ${field.id || ''}`;
  if (/dd[./_-]mm[./_-]yyyy|mm[./_-]dd[./_-]yyyy|yyyy[./_-]mm[./_-]dd/i.test(fullCheck)) return null;

  // Collapse spaces so Singapore SGAC's "D D", "M M", "Y Y Y Y" normalize cleanly to "dd", "mm", "yyyy"!
  const ph = (field.placeholder || '').replace(/\s+/g, '').toLowerCase();
  if (/^(yyyy|xxxx|year|año|ano|год)$/.test(ph)) return 'year';
  if (/^(mm|month|mes|месяц)$/.test(ph)) return 'month';
  if (/^(dd|day|día|dia|день)$/.test(ph)) return 'day';

  const sub = `${field.name || ''} ${field.id || ''} ${field.dataTestId || ''} ${field.formControlName || ''} ${field.ariaLabel || ''}`;
  if (/(?<![a-zа-яё])(yyyy|year|yr|año|ano|год)(?![a-zа-яё])|_year(?![a-z])|year$|(?:birth|expir(?:y|ation)|issue|arrival|depart(?:ure)?)year(?![a-z])/i.test(sub)) return 'year';
  if (/(?<![a-zа-яё])(mm|month|mon|mes|месяц)(?![a-zа-яё])|_month(?![a-z])|month$|(?:birth|expir(?:y|ation)|issue|arrival|depart(?:ure)?)month(?![a-z])/i.test(sub)) return 'month';
  if (/(?<![a-zа-яё])(dd|day|día|dia|день)(?![a-zа-яё])|_day(?![a-z])|day$|(?:birth|expir(?:y|ation)|issue|arrival|depart(?:ure)?)day(?![a-z])/i.test(sub)) return 'day';

  // Fallback for generic sub-label appended with "|" like "Date of Birth | Day" or <select> options inspection (combodate / Jamaica / Bermuda)
  const tail = (field.label || '').split('|').pop()?.trim().toLowerCase() || '';
  const firstOpt = (field.options?.[0]?.text || '').replace(/[^a-zа-яёñíóú]+/gi, '').toLowerCase();
  if (/^(year|yyyy|año|ano|год)$/.test(tail) || /^(year|yyyy|año|ano|год)$/.test(firstOpt)) return 'year';
  if (/^(month|mm|mes|месяц)$/.test(tail) || /^(month|mm|mes|месяц)$/.test(firstOpt)) return 'month';
  if (/^(day|dd|día|dia|день)$/.test(tail) || /^(day|dd|día|dia|день)$/.test(firstOpt)) return 'day';

  // Smart <select> options content classifier (handles Bootstrap combodate with blank option[0] & short 2-year arrival dropdowns)
  if (Array.isArray(field.options) && field.options.length >= 2) {
    const nonEmpty = field.options.map((o) => String(o.text || '').trim()).filter(Boolean);
    if (nonEmpty.length >= 2 && nonEmpty.slice(0, 5).every((t) => /^(19|20)\d{2}$/.test(t))) return 'year';
    if (nonEmpty.length === 12 && nonEmpty.some((t) => /^(jan|feb|mar|apr|january|february|enero|febrero)/i.test(t))) return 'month';
    if (nonEmpty.length === 12 && nonEmpty[0] === '1' && nonEmpty[11] === '12') return 'month';
    if (nonEmpty.length >= 28 && nonEmpty.length <= 31 && /^(0?1)$/.test(nonEmpty[0]) && /^(28|29|30|31)$/.test(nonEmpty[nonEmpty.length - 1])) return 'day';
  }
  return null;
}

function detectDateFormat(field) {
  if (field.type === 'date') return 'YYYY-MM-DD';
  const hay = `${field.label || ''} ${field.placeholder || ''} ${field.name || ''} ${field.id || ''} ${field.title || ''}`.toUpperCase();
  const dmy = hay.match(/DD([./-])MM[./-]YYYY/);
  if (dmy) return `DD${dmy[1]}MM${dmy[1]}YYYY`;
  if (/DD_MM_YYYY|HASDATEPICKER|SCWSHOW/.test(hay)) return 'DD/MM/YYYY';
  const mdy = hay.match(/MM([./-])DD[./-]YYYY/);
  if (mdy) return `MM${mdy[1]}DD${mdy[1]}YYYY`;
  if (/MM_DD_YYYY/.test(hay)) return 'MM/DD/YYYY';
  const ymd = hay.match(/YYYY([./-])MM[./-]DD/);
  if (ymd) return `YYYY${ymd[1]}MM${ymd[1]}DD`;
  return 'DD/MM/YYYY';
}

export function mapFieldsLocal(anonymizedFields, remoteRules = null) {
  // Check if page has a separate phone country code field (e.g. Singapore SGAC)
  const hasPhoneCountryCode = anonymizedFields.some((f) =>
    /(?:country[\s_-]?code|dial(?:ing)?[\s_-]?code|код[\s_-]?страны)/i.test(`${f.label} ${f.name} ${f.id} ${f.ariaLabel}`),
  );
  const remoteFieldRules = Array.isArray(remoteRules?.fieldRules) ? remoteRules.fieldRules : [];

  const mappings = [];
  for (const f of anonymizedFields) {
    const hay = `${f.label || ''} ${f.name || ''} ${f.id || ''} ${f.dataTestId || ''} ${f.formControlName || ''} ${f.placeholder || ''} ${f.ariaLabel || ''} ${f.title || ''}`.trim();

    if (SAFETY_BLOCK_RE.test(hay)) {
      mappings.push({
        fieldId: f.fieldId,
        profileKey: null,
        confidence: 'blocked',
        reason: 'Sensitive / declaration / health / security / CAPTCHA field — human input required',
      });
      continue;
    }

    // Declarative remote config field overrides (checked AFTER hardcoded SAFETY_BLOCK_RE!)
    if (remoteFieldRules.length > 0 && f.type !== 'file') {
      const fId = String(f.id || '').toLowerCase();
      const fName = String(f.name || '').toLowerCase();
      const fLbl = `${f.label || ''} ${f.ariaLabel || ''} ${f.title || ''}`.toLowerCase();
      const fPh = String(f.placeholder || '').toLowerCase();
      const hit = remoteFieldRules.find((r) => {
        if (r.idOrName) {
          const needle = r.idOrName.toLowerCase();
          if (fId === needle || fName === needle || fId.includes(needle) || fName.includes(needle)) return true;
        }
        if (r.labelContains && fLbl.includes(r.labelContains.toLowerCase())) return true;
        if (r.placeholderContains && fPh.includes(r.placeholderContains.toLowerCase())) return true;
        return false;
      });
      if (hit) {
        const isDate = ['birthDate', 'expiryDate', 'issueDate', 'arrivalDate', 'departureDate'].includes(hit.profileKey);
        const datePart = hit.datePart || (isDate ? detectDatePart(f) : null);
        mappings.push({
          fieldId: f.fieldId,
          profileKey: hit.profileKey,
          dateFormat: hit.dateFormat || (isDate && !datePart ? detectDateFormat(f) : undefined),
          datePart: datePart || undefined,
          confidence: 'high',
          reason: 'Matched by remote declarative config',
        });
        continue;
      }
    }

    if (f.type === 'file') {
      if (/(?<![A-Za-zА-Яа-яЁё])(passport|bio[\s_-]?page|travel[\s_-]?doc|паспорт)(?![A-Za-zА-Яа-яЁё])/i.test(hay)) {
        mappings.push({
          fieldId: f.fieldId,
          profileKey: 'passportScanFile',
          confidence: 'high',
          reason: 'Matched passport scan file upload input',
        });
      } else if (/(?<![A-Za-zА-Яа-яЁё])(hotel|booking|reservation|ticket|flight|itinerary|accommodation|брон|билет|отел)(?![A-Za-zА-Яа-яЁё])/i.test(hay)) {
        mappings.push({
          fieldId: f.fieldId,
          profileKey: 'bookingDocFile',
          confidence: 'high',
          reason: 'Matched hotel/flight booking PDF upload input',
        });
      } else {
        mappings.push({
          fieldId: f.fieldId,
          profileKey: null,
          confidence: 'unknown',
          reason: 'Non-passport file upload — attach manually',
        });
      }
      continue;
    }

    // Avoid matching Country/Search listbox helper if label is generic "Search" without context
    const detectedPart = detectDatePart(f);
    let matched = null;
    for (const rule of HEURISTIC_RULES) {
      // A split date input (e.g. Año/Month/Day with placeholder xxxx/mm/dd) must only match a date profileKey!
      if (detectedPart && !['birthDate', 'expiryDate', 'issueDate', 'arrivalDate', 'departureDate'].includes(rule.key)) {
        continue;
      }
      if (rule.re.test(hay)) {
        matched = rule.key;
        break;
      }
    }

    // Bare "Name" input (e.g. Malaysia MDAC id="name" label="Name") -> fullName when page has no separate surname/firstName
    if (!matched && f.tag === 'input' && /^(?:name|full[\s_-]?name)$/i.test(String(f.id || f.name || f.label || '').replace(/\s*\*\s*/g, '').trim())) {
      const hasSplitNames = anonymizedFields.some((o) =>
        /(?:surname|last[\s_-]?name|first[\s_-]?name|given[\s_-]?name|фамили|apellido)/i.test(`${o.label || ''} ${o.name || ''} ${o.id || ''}`),
      );
      if (!hasSplitNames) matched = 'fullName';
    }

    // If a <select> is labeled "Place of Birth" / "pob" (e.g. Malaysia MDAC), options are countries -> use birthCountry!
    if (matched === 'birthPlace' && (f.tag === 'select' || f.type === 'select')) {
      matched = 'birthCountry';
    }

    // If page has split phone (Country Code + Mobile Number), use phoneLocalNumber for the mobile input
    if (matched === 'phone' && hasPhoneCountryCode) {
      matched = 'phoneLocalNumber';
    }

    if (matched) {
      const isDate = ['birthDate', 'expiryDate', 'issueDate', 'arrivalDate', 'departureDate'].includes(matched);
      const datePart = isDate ? detectDatePart(f) : null;
      mappings.push({
        fieldId: f.fieldId,
        profileKey: matched,
        dateFormat: isDate && !datePart ? detectDateFormat(f) : undefined,
        datePart: datePart || undefined,
        confidence: 'high',
        reason: datePart ? `Matched split date (${datePart}) by local heuristics` : 'Matched by local field-label heuristics',
      });
    } else {
      mappings.push({
        fieldId: f.fieldId,
        profileKey: null,
        confidence: 'unknown',
        reason: 'No confident match — review manually',
      });
    }
  }

  return {
    engine: 'local-heuristic',
    outboundPayload: null,
    mappings,
  };
}

export async function mapFieldsWithDeepSeek(anonymizedFields, apiKey, model = 'deepseek-chat', endpoint = 'https://api.deepseek.com/v1/chat/completions') {
  const outboundPayload = {
    note: 'ZERO-PII PAYLOAD: contains only empty form DOM field labels, placeholders, and abstract schema keys.',
    schemaKeys: PROFILE_SCHEMA_KEYS,
    pageFields: anonymizedFields.map((f) => ({
      fieldId: f.fieldId,
      tag: f.tag,
      type: f.type,
      name: f.name,
      id: f.id,
      formControlName: f.formControlName,
      label: f.label,
      placeholder: f.placeholder,
      ariaLabel: f.ariaLabel,
      title: f.title,
      section: f.section,
      options: f.options ? f.options.slice(0, 25) : undefined,
    })),
  };

  const systemPrompt = [
    'You are a DOM form-schema mapper for a visa autofill assistant.',
    'Analyze the anonymized DOM fields in pageFields and map each fieldId to the best matching key from schemaKeys, or null if none applies.',
    'CRITICAL RULES:',
    '1. NEVER map CAPTCHA, verification code, password, payment, legal declaration checkboxes, or background/security/health/immigration yes/no questions (return profileKey: null, confidence: "blocked").',
    '2. If a date is split into 3 separate inputs (yyyy / mm / dd or D D / M M / Y Y Y Y or Día / Mes / Año), map each to the date key (e.g. "birthDate") AND set datePart to "year", "month", or "day".',
    '3. For single date text inputs, infer dateFormat from label/placeholder (e.g. "DD/MM/YYYY", "MM/DD/YYYY", "DD.MM.YYYY", or "YYYY-MM-DD" for input type="date").',
    '4. If both First Name and Middle Name inputs exist, map First Name -> "firstName" and Middle Name -> "middleName".',
    '5. Return STRICT JSON object: { "mappings": [ { "fieldId": string, "profileKey": string|null, "dateFormat": string|null, "datePart": "year"|"month"|"day"|null, "confidence": "high"|"medium"|"unknown"|"blocked", "reason": string } ] }.',
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(outboundPayload) },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`DeepSeek API ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(text);

  return {
    engine: `deepseek:${model}`,
    outboundPayload,
    mappings: Array.isArray(parsed.mappings) ? parsed.mappings : [],
  };
}

export async function mapFieldsWithGemini(anonymizedFields, apiKey, model = 'gemini-2.5-flash') {
  const outboundPayload = {
    note: 'ZERO-PII PAYLOAD: contains only empty form DOM field labels, placeholders, and abstract schema keys.',
    schemaKeys: PROFILE_SCHEMA_KEYS,
    pageFields: anonymizedFields.map((f) => ({
      fieldId: f.fieldId,
      tag: f.tag,
      type: f.type,
      name: f.name,
      id: f.id,
      formControlName: f.formControlName,
      label: f.label,
      placeholder: f.placeholder,
      ariaLabel: f.ariaLabel,
      title: f.title,
      section: f.section,
      options: f.options ? f.options.slice(0, 25) : undefined,
    })),
  };

  const prompt = [
    'You are a DOM form-schema mapper for a visa autofill assistant.',
    'Analyze the anonymized DOM fields in pageFields and map each fieldId to the best matching key from schemaKeys, or null if none applies.',
    'CRITICAL RULES:',
    '1. NEVER map CAPTCHA, verification code, password, payment, legal declaration checkboxes, or background/security/health/immigration yes/no questions (return profileKey: null, confidence: "blocked").',
    '2. If a date is split into 3 separate inputs (yyyy / mm / dd or D D / M M / Y Y Y Y or Día / Mes / Año), map each to the date key (e.g. "birthDate") AND set datePart to "year", "month", or "day".',
    '3. For single date text inputs, infer dateFormat from label/placeholder (e.g. "DD/MM/YYYY", "MM/DD/YYYY", "DD.MM.YYYY", or "YYYY-MM-DD" for input type="date").',
    '4. If both First Name and Middle Name inputs exist, map First Name -> "firstName" and Middle Name -> "middleName".',
    '5. Return JSON object: { "mappings": [ { "fieldId": string, "profileKey": string|null, "dateFormat": string|null, "datePart": "year"|"month"|"day"|null, "confidence": "high"|"medium"|"unknown"|"blocked", "reason": string } ] }.',
    '',
    JSON.stringify(outboundPayload),
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const parsed = JSON.parse(text);

  return {
    engine: `gemini:${model}`,
    outboundPayload,
    mappings: Array.isArray(parsed.mappings) ? parsed.mappings : [],
  };
}

export const DEFAULT_BACKPACK_PROXY_URL = 'https://backpack.travel/api/visa-autofill/map-schema';

/**
 * Hybrid Local + backpack.travel Zero-PII DeepSeek Proxy mapper.
 * 1) Runs local offline heuristics first.
 * 2) If all fields are already mapped/blocked, makes 0 network calls!
 * 3) If unknown fields remain, sends ONLY empty anonymized DOM field labels (0 bytes PII)
 *    to backpack.travel's cached DeepSeek proxy (no API key shipped in extension!).
 */
function isAllowedProxyUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol === 'https:' && u.hostname === 'backpack.travel' && u.pathname.startsWith('/api/visa-autofill/')) {
      return true;
    }
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return true;
    }
  } catch {}
  return false;
}

function scrubPiiFromSchemaText(rawText, activeProfile = null) {
  let s = String(rawText || '');
  if (!s) return '';
  // 1) Strip MRZ lines, real emails, international phones, and 13-19 digit card numbers FIRST (before partial token replacement breaks patterns)
  s = s.replace(/P<[A-Z]{3}[A-Z0-9<]{5,}/g, '[MRZ]');
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, (m) => (/@(?:example\.(?:com|org|net)|domain\.com|email\.com|mail\.com)$/i.test(m) ? m : '[EMAIL]'));
  s = s.replace(/\+\d[\d\s()-]{8,}/g, (m) => (/\+?(?:123|000|999|xxx)/i.test(m) ? m : '[PHONE]'));
  s = s.replace(/\b(?:\d[\s-]?){13,19}\b/g, '[NUM]');
  // 2) Strip any accidental echo of the user's own loaded PII (e.g. "Applicant: IVANOV 761234567" in a step-2 heading)
  if (activeProfile && typeof activeProfile === 'object') {
    const piiTokens = [
      activeProfile.passportNumber,
      activeProfile.email,
      activeProfile.phone,
      activeProfile.surname,
      activeProfile.givenNames,
    ].map((v) => String(v || '').trim()).filter((v) => v.length >= 4);
    for (const tok of piiTokens) {
      const re = new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      s = s.replace(re, '[REDACTED]');
    }
  }
  return s;
}

export async function mapFieldsWithBackpackProxy(
  anonymizedFields,
  portalHost = 'unknown.gov',
  proxyUrl = DEFAULT_BACKPACK_PROXY_URL,
  pageLang = '',
  activeProfile = null,
) {
  const localRes = mapFieldsLocal(anonymizedFields);
  const unknownFields = localRes.mappings.filter((m) => m.confidence === 'unknown' && !m.profileKey);
  if (unknownFields.length === 0) {
    return {
      ...localRes,
      engine: 'local-heuristic (100% matched offline, 0 proxy calls)',
    };
  }

  const targetProxyUrl = isAllowedProxyUrl(proxyUrl) ? proxyUrl : DEFAULT_BACKPACK_PROXY_URL;
  const scrub = (v, max = 140) => scrubPiiFromSchemaText(v, activeProfile).slice(0, max);

  const outboundPayload = {
    portalHost: String(portalHost || 'unknown.gov').replace(/^https?:\/\//i, '').split('/')[0].toLowerCase(),
    pageLang: String(pageLang || '').slice(0, 12),
    fields: anonymizedFields.map((f) => ({
      fieldId: f.fieldId,
      tag: f.tag || '',
      type: f.type || '',
      name: scrub(f.name, 100),
      id: scrub(f.id, 100),
      formControlName: scrub(f.formControlName, 100),
      label: scrub(f.label, 160),
      placeholder: scrub(f.placeholder, 160),
      ariaLabel: scrub(f.ariaLabel, 160),
      title: scrub(f.title, 160),
      section: scrub(f.section, 100),
      options: f.options ? f.options.slice(0, 8).map((o) => ({ text: scrub(o.text, 50) })) : undefined,
    })),
  };

  const ac = new AbortController();
  const timeoutId = setTimeout(() => ac.abort(), 3800);
  let res;
  try {
    res = await fetch(targetProxyUrl, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(outboundPayload),
      signal: ac.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Backpack DeepSeek Proxy HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const proxyById = new Map((data.mappings || []).map((m) => [m.fieldId, m]));

  // Merge: keep all local safety blocks & high-confidence local matches; fill gaps from proxy!
  const merged = localRes.mappings.map((lm) => {
    if (lm.confidence === 'blocked') return lm;
    const pm = proxyById.get(lm.fieldId);
    if (!pm) return lm;
    if (pm.confidence === 'blocked') return pm;
    if (!lm.profileKey && pm.profileKey) {
      return {
        ...lm,
        profileKey: pm.profileKey,
        dateFormat: pm.dateFormat || lm.dateFormat,
        datePart: pm.datePart || lm.datePart,
        confidence: pm.confidence || 'medium',
        reason: pm.reason || 'Mapped by backpack.travel DeepSeek proxy',
      };
    }
    return lm;
  });

  return {
    engine: `${data.engine || 'deepseek-proxy'}${data.cached ? ' (cache hit, $0)' : ' (live)'}`,
    outboundPayload,
    mappings: merged,
  };
}
