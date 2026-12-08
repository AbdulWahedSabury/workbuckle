// Sample CVs for scripts/seed-fake-talent.ts: one fictional person per field,
// each with a full anonymised talent profile (schemas/TalentProfileSchema.ts).
// Employers are generic descriptions, never real companies. Order matters: a
// person's id comes from their place in this list, so only append.
import type { TalentProfile } from '@/schemas/TalentProfileSchema';

export type FakeTalent = { first: string; last: string; position: string; profile: TalentProfile };

const lang = (language: string, level: string) => ({ language, level });

export const FAKE_TALENT: FakeTalent[] = [
  {
    first: 'Alexis', last: 'Theodorou', position: 'Registered Nurse',
    profile: {
      headline: 'Registered Nurse, Surgical and Emergency Care',
      summary: 'Registered nurse with 9 years in surgical wards and a busy emergency department. Experienced in triage, post-operative care and mentoring newly qualified nurses. Calm under pressure and precise with medication and patient records.',
      yearsOfExperience: 9,
      skills: ['Triage', 'Post-operative care', 'IV therapy', 'Wound management', 'Medication administration', 'Electronic patient records', 'Basic and advanced life support', 'Mentoring'],
      experience: [
        { title: 'Senior Staff Nurse, Emergency Department', employer: 'Private general hospital', location: 'Nicosia', period: '2020 - present', highlights: ['Triages up to 60 patients per shift', 'Mentored 8 newly qualified nurses', 'Led the switch to electronic triage records'] },
        { title: 'Staff Nurse, Surgical Ward', employer: 'Public district hospital', location: 'Limassol', period: '2016 - 2020', highlights: ['Cared for 12 post-operative patients per shift', 'Infection control link nurse for the ward'] },
      ],
      education: [{ qualification: 'BSc Nursing', institution: 'Cyprus University of Technology', period: '2012 - 2016' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent')],
      certifications: ['Cyprus Nursing and Midwifery Council registration', 'Advanced Life Support (ALS)', 'Triage Manchester system'],
    },
  },
  {
    first: 'Joanna', last: 'Kowalczyk', position: 'Care Assistant',
    profile: {
      headline: 'Elderly Care Assistant',
      summary: 'Care assistant with 6 years supporting elderly residents in care homes and private homes. Experienced with dementia care, mobility support and personal hygiene, and trusted by families to keep daily care logs.',
      yearsOfExperience: 6,
      skills: ['Dementia care', 'Personal care', 'Mobility and hoist transfers', 'Medication reminders', 'Meal preparation', 'Care logs', 'First aid'],
      experience: [
        { title: 'Live-in Carer', employer: 'Private household', location: 'Paphos', period: '2022 - present', highlights: ['Full-time care for a resident with Parkinson\'s disease', 'Coordinates physiotherapy and doctor visits'] },
        { title: 'Care Assistant', employer: 'Residential care home, 40 beds', location: 'Larnaca', period: '2018 - 2022', highlights: ['Supported 10 residents per shift', 'Trained 4 new carers in safe moving and handling'] },
      ],
      education: [{ qualification: 'Vocational Certificate in Social Care', institution: null, period: '2017 - 2018' }],
      languages: [lang('Polish', 'Native'), lang('English', 'Good'), lang('Greek', 'Basic')],
      certifications: ['First Aid at Work', 'Safe Moving and Handling', 'Dementia Awareness'],
    },
  },
  {
    first: 'Michalis', last: 'Stylianou', position: 'Electrician',
    profile: {
      headline: 'Licensed Electrician, Residential and Commercial',
      summary: 'Licensed electrician with 11 years installing and maintaining electrical systems in apartment blocks, offices and hotels. Reads drawings, works to EAC standards and supervises apprentices on site.',
      yearsOfExperience: 11,
      skills: ['Electrical installations', 'Distribution boards', 'Fault finding', 'Lighting and power circuits', 'Solar PV installation', 'Reading electrical drawings', 'Testing and certification', 'Health and safety'],
      experience: [
        { title: 'Lead Electrician', employer: 'Electrical contractor', location: 'Limassol', period: '2017 - present', highlights: ['Wired 6 residential towers of 20+ floors', 'Installed 150 kW of rooftop solar PV', 'Supervises 3 apprentices'] },
        { title: 'Maintenance Electrician', employer: '4-star hotel, 220 rooms', location: 'Ayia Napa', period: '2013 - 2017', highlights: ['Planned maintenance for kitchens, pools and HVAC controls'] },
      ],
      education: [{ qualification: 'Technical School Diploma, Electrical Installations', institution: 'Technical School of Limassol', period: '2010 - 2013' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Good')],
      certifications: ['Electrician licence, Category A', 'Solar PV installer certificate', 'Working at height'],
    },
  },
  {
    first: 'Bogdan', last: 'Marin', position: 'Plumber',
    profile: {
      headline: 'Plumber and HVAC Technician',
      summary: 'Plumber with 8 years in new builds and hotel maintenance, also trained on air conditioning and heat pump systems. Works independently on call-outs and to schedule on construction sites.',
      yearsOfExperience: 8,
      skills: ['Water supply and drainage', 'Pipe fitting (PPR, copper, PEX)', 'Bathroom installations', 'Heat pumps', 'Split AC installation', 'Leak detection', 'Pressure testing'],
      experience: [
        { title: 'Plumber', employer: 'Construction company', location: 'Larnaca', period: '2019 - present', highlights: ['First and second fix plumbing for 80 apartments', 'Installed heat pump systems in 25 houses'] },
        { title: 'Maintenance Technician', employer: 'Beach resort, 300 rooms', location: 'Protaras', period: '2016 - 2019', highlights: ['Handled 15 to 20 maintenance tickets a day in season'] },
      ],
      education: [{ qualification: 'Vocational Qualification, Plumbing and Heating', institution: null, period: '2014 - 2016' }],
      languages: [lang('Romanian', 'Native'), lang('English', 'Good')],
      certifications: ['F-Gas handling certificate', 'Working at height'],
    },
  },
  {
    first: 'Antonis', last: 'Efstathiou', position: 'Digital Marketing Specialist',
    profile: {
      headline: 'Digital Marketing Specialist, Paid Social and SEO',
      summary: 'Digital marketer with 5 years running paid campaigns and SEO for hospitality and real estate brands. Manages monthly ad budgets up to EUR 40,000 and reports results in clear dashboards.',
      yearsOfExperience: 5,
      skills: ['Meta Ads', 'Google Ads', 'SEO', 'GA4', 'Google Tag Manager', 'Email marketing', 'Copywriting', 'Looker Studio dashboards', 'A/B testing'],
      experience: [
        { title: 'Performance Marketing Specialist', employer: 'Digital agency', location: 'Limassol', period: '2022 - present', highlights: ['Cut cost per lead by 35% for a property developer', 'Manages 9 client ad accounts'] },
        { title: 'Marketing Executive', employer: 'Hotel group, 4 properties', location: 'Paphos', period: '2020 - 2022', highlights: ['Grew direct bookings from the website by 22% in one year'] },
      ],
      education: [{ qualification: 'BA Marketing', institution: 'University of Nicosia', period: '2016 - 2020' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent'), lang('French', 'Intermediate')],
      certifications: ['Google Ads Search certification', 'Meta Certified Media Buying Professional', 'Google Analytics certification'],
    },
  },
  {
    first: 'Leila', last: 'Mansour', position: 'Graphic Designer',
    profile: {
      headline: 'Graphic Designer, Brand and Social',
      summary: 'Graphic designer with 6 years creating brand identities, social media content and print for restaurants, retail and events. Works quickly in Adobe Creative Cloud and Figma and delivers print-ready files.',
      yearsOfExperience: 6,
      skills: ['Brand identity', 'Social media design', 'Adobe Illustrator', 'Adobe Photoshop', 'Adobe InDesign', 'Figma', 'Print production', 'Motion graphics basics'],
      experience: [
        { title: 'Senior Graphic Designer', employer: 'Creative studio', location: 'Nicosia', period: '2021 - present', highlights: ['Designed 14 brand identities', 'Produces about 60 social posts a month across 5 clients'] },
        { title: 'Graphic Designer', employer: 'Printing house', location: 'Beirut', period: '2018 - 2021', highlights: ['Prepared menus, packaging and large-format print files'] },
      ],
      education: [{ qualification: 'BA Graphic Design', institution: null, period: '2014 - 2018' }],
      languages: [lang('Arabic', 'Native'), lang('English', 'Fluent'), lang('French', 'Good')],
      certifications: ['Adobe Certified Professional, Illustrator'],
    },
  },
  {
    first: 'Panagiotis', last: 'Louca', position: 'Data Analyst',
    profile: {
      headline: 'Data Analyst, SQL and Power BI',
      summary: 'Data analyst with 4 years turning sales and operations data into dashboards and forecasts for retail and fintech companies. Strong in SQL and Python, and presents findings to non-technical managers.',
      yearsOfExperience: 4,
      skills: ['SQL', 'Python (pandas)', 'Power BI', 'Excel', 'Data modelling', 'Forecasting', 'ETL', 'Stakeholder reporting'],
      experience: [
        { title: 'Data Analyst', employer: 'Fintech company', location: 'Limassol', period: '2023 - present', highlights: ['Built 12 Power BI dashboards used by management', 'Automated weekly reporting, saving about 6 hours a week'] },
        { title: 'Junior BI Analyst', employer: 'Retail chain, 30 stores', location: 'Nicosia', period: '2021 - 2023', highlights: ['Produced store-level sales forecasts within 5% accuracy'] },
      ],
      education: [{ qualification: 'MSc Data Science', institution: 'University of Cyprus', period: '2019 - 2021' }, { qualification: 'BSc Mathematics', institution: 'University of Patras', period: '2015 - 2019' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent')],
      certifications: ['Microsoft Certified: Power BI Data Analyst Associate'],
    },
  },
  {
    first: 'Rajesh', last: 'Menon', position: 'DevOps Engineer',
    profile: {
      headline: 'DevOps and Cloud Engineer',
      summary: 'DevOps engineer with 7 years building CI/CD pipelines and running production systems on AWS. Experienced with Kubernetes, infrastructure as code and on-call support for payment platforms.',
      yearsOfExperience: 7,
      skills: ['AWS', 'Kubernetes', 'Docker', 'Terraform', 'GitHub Actions', 'Linux', 'Prometheus and Grafana', 'PostgreSQL', 'Bash'],
      experience: [
        { title: 'Senior DevOps Engineer', employer: 'Payments company', location: 'Limassol', period: '2021 - present', highlights: ['Moved 40 services to Kubernetes', 'Cut cloud costs by 28%', 'Kept 99.95% uptime'] },
        { title: 'Systems Engineer', employer: 'IT services company', location: 'Bangalore', period: '2017 - 2021', highlights: ['Automated server builds with Terraform and Ansible'] },
      ],
      education: [{ qualification: 'BTech Computer Science', institution: null, period: '2013 - 2017' }],
      languages: [lang('English', 'Fluent'), lang('Hindi', 'Native'), lang('Malayalam', 'Native')],
      certifications: ['AWS Certified Solutions Architect, Associate', 'Certified Kubernetes Administrator (CKA)'],
    },
  },
  {
    first: 'Despina', last: 'Kallis', position: 'HR Officer',
    profile: {
      headline: 'HR Officer, Recruitment and Payroll',
      summary: 'HR officer with 6 years handling recruitment, onboarding, payroll inputs and employee relations for companies of 80 to 400 staff. Knows Cyprus employment law basics and social insurance procedures.',
      yearsOfExperience: 6,
      skills: ['Recruitment', 'Onboarding', 'Payroll inputs', 'Social insurance procedures', 'Employment contracts', 'HRIS', 'Employee relations', 'Training coordination'],
      experience: [
        { title: 'HR Officer', employer: 'Hotel group, 400 staff', location: 'Limassol', period: '2021 - present', highlights: ['Hires about 150 seasonal staff each year', 'Introduced a digital onboarding pack'] },
        { title: 'HR Assistant', employer: 'Shipping company', location: 'Limassol', period: '2018 - 2021', highlights: ['Kept records for 80 office and crew staff'] },
      ],
      education: [{ qualification: 'BA Business Administration, HR Management', institution: 'Frederick University', period: '2014 - 2018' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent')],
      certifications: ['CIPD Level 5 Associate Diploma'],
    },
  },
  {
    first: 'Kiran', last: 'Thapa', position: 'Security Officer',
    profile: {
      headline: 'Security Officer, Hotels and Events',
      summary: 'Security officer with 7 years protecting hotels, shopping centres and large events. Experienced with CCTV, access control and incident reports, and keeps a calm, polite manner with guests.',
      yearsOfExperience: 7,
      skills: ['Patrols', 'CCTV monitoring', 'Access control', 'Incident reports', 'Crowd management', 'Fire safety', 'First aid', 'Customer service'],
      experience: [
        { title: 'Security Officer', employer: '5-star resort', location: 'Limassol', period: '2021 - present', highlights: ['Night shift lead for a team of 4', 'Handles VIP guest arrivals'] },
        { title: 'Security Guard', employer: 'Security company', location: 'Dubai', period: '2017 - 2021', highlights: ['Covered shopping mall and concert security for crowds of 10,000+'] },
      ],
      education: [{ qualification: 'Secondary School Certificate', institution: null, period: null }],
      languages: [lang('Nepali', 'Native'), lang('English', 'Good'), lang('Hindi', 'Good')],
      certifications: ['Security guard licence', 'Fire safety training', 'First Aid at Work'],
    },
  },
  {
    first: 'Valeria', last: 'Rossi', position: 'Hairdresser',
    profile: {
      headline: 'Hairdresser and Colourist',
      summary: 'Hairdresser with 9 years in city salons and a hotel beauty salon. Specialist in colour, balayage and bridal styling, with a loyal client base and strong retail sales of hair products.',
      yearsOfExperience: 9,
      skills: ['Cutting and styling', 'Colour and balayage', 'Bridal hair', 'Keratin treatments', 'Client consultations', 'Product retail', 'Salon hygiene'],
      experience: [
        { title: 'Senior Stylist', employer: 'Hotel beauty salon', location: 'Paphos', period: '2020 - present', highlights: ['Styles about 40 weddings a season', 'Top retail sales in the salon for 2 years'] },
        { title: 'Stylist', employer: 'City hair salon', location: 'Milan', period: '2015 - 2020', highlights: ['Trained 3 junior stylists in colour techniques'] },
      ],
      education: [{ qualification: 'Professional Diploma in Hairdressing', institution: null, period: '2013 - 2015' }],
      languages: [lang('Italian', 'Native'), lang('English', 'Good'), lang('Spanish', 'Basic')],
      certifications: ['Advanced Colour Technician'],
    },
  },
  {
    first: 'Savvas', last: 'Christofi', position: 'Warehouse Supervisor',
    profile: {
      headline: 'Warehouse Supervisor, Logistics',
      summary: 'Warehouse supervisor with 10 years in food and beverage distribution. Runs teams of up to 18, keeps stock accurate with WMS and barcode scanning, and plans daily dispatch to hotels and supermarkets.',
      yearsOfExperience: 10,
      skills: ['Warehouse management systems', 'Stock control', 'Dispatch planning', 'Forklift operation', 'Cold chain', 'Team leadership', 'Health and safety', 'Excel'],
      experience: [
        { title: 'Warehouse Supervisor', employer: 'Food distributor', location: 'Nicosia', period: '2019 - present', highlights: ['Leads 18 staff across 2 shifts', 'Raised stock accuracy from 94% to 99.2%'] },
        { title: 'Warehouse Operative and Forklift Driver', employer: 'Beverage importer', location: 'Larnaca', period: '2014 - 2019', highlights: ['Loaded about 30 delivery routes a day'] },
      ],
      education: [{ qualification: 'Lyceum Leaving Certificate', institution: null, period: null }],
      languages: [lang('Greek', 'Native'), lang('English', 'Good')],
      certifications: ['Forklift licence', 'HACCP Level 2', 'Fire warden'],
    },
  },
  {
    first: 'Fatima', last: 'Benali', position: 'Pastry Chef',
    profile: {
      headline: 'Pastry Chef',
      summary: 'Pastry chef with 8 years in 5-star hotels and an artisan bakery. Makes plated desserts, viennoiserie, wedding cakes and breakfast pastry for up to 600 guests a day, with careful food cost control.',
      yearsOfExperience: 8,
      skills: ['Plated desserts', 'Viennoiserie', 'Chocolate work', 'Wedding cakes', 'Bread and sourdough', 'Menu costing', 'HACCP', 'Team training'],
      experience: [
        { title: 'Pastry Chef', employer: '5-star resort, 350 rooms', location: 'Limassol', period: '2021 - present', highlights: ['Runs a pastry team of 5', 'Created a new afternoon tea menu that doubled sales'] },
        { title: 'Pastry Commis, then Demi Chef', employer: 'Luxury city hotel', location: 'Casablanca', period: '2016 - 2021', highlights: ['Prepared desserts for banquets of 800 guests'] },
      ],
      education: [{ qualification: 'Diploma in Pastry Arts', institution: null, period: '2014 - 2016' }],
      languages: [lang('Arabic', 'Native'), lang('French', 'Fluent'), lang('English', 'Good')],
      certifications: ['HACCP Level 3'],
    },
  },
  {
    first: 'Andrea', last: 'Pieri', position: 'Primary School Teacher',
    profile: {
      headline: 'Primary School Teacher, English Curriculum',
      summary: 'Primary teacher with 7 years teaching Years 2 to 6 in private English-curriculum schools. Plans engaging lessons, supports pupils with English as an additional language and works closely with parents.',
      yearsOfExperience: 7,
      skills: ['Lesson planning', 'English National Curriculum', 'Classroom management', 'EAL support', 'Assessment and reporting', 'Parent communication', 'Google Classroom'],
      experience: [
        { title: 'Class Teacher, Year 4', employer: 'Private English school', location: 'Limassol', period: '2020 - present', highlights: ['Class of 24 pupils from 11 nationalities', 'Leads the school reading programme'] },
        { title: 'Class Teacher', employer: 'Primary school', location: 'Manchester', period: '2017 - 2020', highlights: ['Taught Years 2 and 3'] },
      ],
      education: [{ qualification: 'PGCE Primary Education', institution: 'Manchester Metropolitan University', period: '2016 - 2017' }, { qualification: 'BA English Literature', institution: null, period: '2013 - 2016' }],
      languages: [lang('English', 'Native'), lang('Greek', 'Good')],
      certifications: ['Qualified Teacher Status (QTS)', 'Child safeguarding training'],
    },
  },
  {
    first: 'Georgia', last: 'Neophytou', position: 'Legal Assistant',
    profile: {
      headline: 'Legal Assistant, Corporate and Real Estate',
      summary: 'Legal assistant with 5 years in a corporate and property law firm. Prepares company registration documents, sale contracts and court filings, and manages deadlines for 4 lawyers.',
      yearsOfExperience: 5,
      skills: ['Company formations', 'Property sale contracts', 'Court filings', 'Legal research', 'Document management', 'Deadline tracking', 'Client correspondence', 'Certified translations coordination'],
      experience: [
        { title: 'Legal Assistant', employer: 'Law firm, 25 staff', location: 'Nicosia', period: '2021 - present', highlights: ['Prepares about 15 company formations a month', 'Supports 4 lawyers on property transactions'] },
        { title: 'Legal Secretary', employer: 'Small law office', location: 'Larnaca', period: '2019 - 2021', highlights: ['Managed the diary and filing for 2 advocates'] },
      ],
      education: [{ qualification: 'LLB Law', institution: 'European University Cyprus', period: '2015 - 2019' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent'), lang('Russian', 'Intermediate')],
      certifications: [],
    },
  },
  {
    first: 'Aleksandr', last: 'Kuznetsov', position: 'Mobile Developer',
    profile: {
      headline: 'Mobile Developer, iOS and React Native',
      summary: 'Mobile developer with 6 years building iOS and cross-platform apps for e-commerce and travel. Shipped apps with over 500,000 downloads and cares about smooth performance and clean architecture.',
      yearsOfExperience: 6,
      skills: ['Swift', 'SwiftUI', 'React Native', 'TypeScript', 'REST and GraphQL', 'Firebase', 'App Store releases', 'Unit and UI testing'],
      experience: [
        { title: 'Senior Mobile Developer', employer: 'Travel booking platform', location: 'Limassol', period: '2022 - present', highlights: ['Rebuilt the booking app in React Native', 'Raised app store rating from 3.9 to 4.7'] },
        { title: 'iOS Developer', employer: 'E-commerce company', location: 'Saint Petersburg', period: '2018 - 2022', highlights: ['Built the checkout flow used by 500,000+ customers'] },
      ],
      education: [{ qualification: 'BSc Software Engineering', institution: null, period: '2014 - 2018' }],
      languages: [lang('Russian', 'Native'), lang('English', 'Fluent')],
      certifications: [],
    },
  },
  {
    first: 'Elpida', last: 'Zenonos', position: 'Pharmacy Assistant',
    profile: {
      headline: 'Pharmacy Assistant',
      summary: 'Pharmacy assistant with 5 years in community pharmacies. Dispenses prescriptions under pharmacist supervision, advises customers on cosmetics and over-the-counter products, and manages stock and expiry dates.',
      yearsOfExperience: 5,
      skills: ['Prescription dispensing support', 'Over-the-counter advice', 'Dermocosmetics', 'Stock and expiry control', 'GESY prescriptions system', 'Cash handling', 'Customer service'],
      experience: [
        { title: 'Pharmacy Assistant', employer: 'Community pharmacy', location: 'Limassol', period: '2021 - present', highlights: ['Serves about 120 customers a day', 'Runs the dermocosmetics corner'] },
        { title: 'Retail Assistant', employer: 'Health and beauty store', location: 'Nicosia', period: '2019 - 2021', highlights: ['Exceeded monthly sales targets 18 months in a row'] },
      ],
      education: [{ qualification: 'Diploma in Pharmacy Technician Studies', institution: null, period: '2017 - 2019' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Good')],
      certifications: ['First Aid'],
    },
  },
  {
    first: 'Mihai', last: 'Dumitru', position: 'Heavy Machinery Operator',
    profile: {
      headline: 'Excavator and Heavy Machinery Operator',
      summary: 'Heavy machinery operator with 12 years on road works, foundations and quarries. Operates excavators, loaders and mobile cranes safely and does daily machine checks and basic maintenance.',
      yearsOfExperience: 12,
      skills: ['Excavator operation', 'Wheel loader', 'Mobile crane', 'Earthworks and trenching', 'Reading site levels', 'Daily machine inspections', 'Site safety'],
      experience: [
        { title: 'Machinery Operator', employer: 'Civil works contractor', location: 'Paphos', period: '2018 - present', highlights: ['Dug foundations for 3 hotel projects', 'Zero safety incidents in 6 years'] },
        { title: 'Excavator Operator', employer: 'Road construction company', location: 'Bucharest', period: '2012 - 2018', highlights: ['Worked on 40 km of motorway earthworks'] },
      ],
      education: [{ qualification: 'Vocational Certificate, Construction Machinery', institution: null, period: '2010 - 2012' }],
      languages: [lang('Romanian', 'Native'), lang('English', 'Basic')],
      certifications: ['Excavator operator licence', 'Mobile crane operator licence', 'Driving licence, category C'],
    },
  },
  {
    first: 'Sofia', last: 'Andreou', position: 'Customer Support Agent',
    profile: {
      headline: 'Customer Support Agent, Multilingual',
      summary: 'Customer support agent with 4 years in fintech and online travel. Handles chat, email and phone in 3 languages, solves account and payment issues on first contact, and keeps satisfaction scores high.',
      yearsOfExperience: 4,
      skills: ['Live chat support', 'Email and phone support', 'Zendesk', 'Salesforce Service Cloud', 'KYC document checks', 'Complaint handling', 'Knowledge base writing'],
      experience: [
        { title: 'Customer Support Agent', employer: 'Online broker', location: 'Limassol', period: '2022 - present', highlights: ['Handles about 70 tickets a day', 'Customer satisfaction score of 96%'] },
        { title: 'Reservations Agent', employer: 'Online travel agency', location: 'Larnaca', period: '2020 - 2022', highlights: ['Rebooked travellers during flight disruptions in 3 languages'] },
      ],
      education: [{ qualification: 'BA Tourism Management', institution: null, period: '2016 - 2020' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent'), lang('German', 'Fluent')],
      certifications: [],
    },
  },
  {
    first: 'Nikolas', last: 'Agathocleous', position: 'Project Manager',
    profile: {
      headline: 'Construction Project Manager',
      summary: 'Project manager with 14 years delivering residential and hospitality projects worth up to EUR 35 million. Controls budgets, programmes and contractors from design to handover, and reports to investors monthly.',
      yearsOfExperience: 14,
      skills: ['Project planning', 'Cost control', 'Contract administration (FIDIC)', 'Primavera P6', 'MS Project', 'Risk management', 'Stakeholder reporting', 'Quality assurance'],
      experience: [
        { title: 'Project Manager', employer: 'Real estate developer', location: 'Limassol', period: '2018 - present', highlights: ['Delivered a EUR 35M seafront tower 2 months early', 'Manages 6 main contractors'] },
        { title: 'Site Engineer, then Assistant PM', employer: 'General contractor', location: 'Nicosia', period: '2010 - 2018', highlights: ['Worked on 2 hotels and a hospital extension'] },
      ],
      education: [{ qualification: 'MSc Construction Project Management', institution: null, period: '2009 - 2010' }, { qualification: 'BEng Civil Engineering', institution: 'National Technical University of Athens', period: '2004 - 2009' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Fluent')],
      certifications: ['PMP (Project Management Professional)', 'ETEK registered civil engineer'],
    },
  },
  {
    first: 'Grace', last: 'Okafor', position: 'Social Media Manager',
    profile: {
      headline: 'Social Media Manager and Content Creator',
      summary: 'Social media manager with 5 years growing Instagram, TikTok and LinkedIn accounts for lifestyle, beauty and hospitality brands. Plans content calendars, films short-form video and reports on growth monthly.',
      yearsOfExperience: 5,
      skills: ['Content strategy', 'Instagram and TikTok', 'LinkedIn', 'Short-form video editing (CapCut, Premiere)', 'Community management', 'Influencer coordination', 'Canva', 'Analytics and reporting'],
      experience: [
        { title: 'Social Media Manager', employer: 'Beach club and restaurant group', location: 'Ayia Napa', period: '2022 - present', highlights: ['Grew Instagram from 8,000 to 46,000 followers', 'Runs 4 influencer events per season'] },
        { title: 'Content Creator', employer: 'Beauty brand', location: 'Lagos', period: '2019 - 2022', highlights: ['Produced 300+ short videos', 'Best video reached 2.1 million views'] },
      ],
      education: [{ qualification: 'BSc Mass Communication', institution: null, period: '2015 - 2019' }],
      languages: [lang('English', 'Native'), lang('Yoruba', 'Native'), lang('French', 'Basic')],
      certifications: ['Meta Certified Community Manager'],
    },
  },
  {
    first: 'Charalambos', last: 'Vasiliou', position: 'Auto Mechanic',
    profile: {
      headline: 'Auto Mechanic and Diagnostics Technician',
      summary: 'Auto mechanic with 10 years servicing petrol, diesel and hybrid cars at dealerships and independent garages. Strong in electronic diagnostics and trusted to train apprentices.',
      yearsOfExperience: 10,
      skills: ['Engine diagnostics', 'Hybrid vehicle servicing', 'Brakes and suspension', 'Air conditioning service', 'OBD scanners', 'Scheduled maintenance', 'Tyre fitting'],
      experience: [
        { title: 'Senior Technician', employer: 'Car dealership workshop', location: 'Nicosia', period: '2019 - present', highlights: ['Services about 8 cars a day', 'Certified on the brand\'s hybrid systems'] },
        { title: 'Mechanic', employer: 'Independent garage', location: 'Larnaca', period: '2014 - 2019', highlights: ['Trained 2 apprentices'] },
      ],
      education: [{ qualification: 'Technical School Diploma, Automotive Mechanics', institution: 'Technical School of Nicosia', period: '2011 - 2014' }],
      languages: [lang('Greek', 'Native'), lang('English', 'Good')],
      certifications: ['High-voltage hybrid vehicle safety', 'F-Gas mobile AC certificate'],
    },
  },
];
