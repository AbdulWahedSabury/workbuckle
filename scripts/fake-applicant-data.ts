// Fake applicants for the jobs already in a local database, used by
// scripts/seed-fake-talent.ts. `job` is matched against job titles
// (case-insensitive), so it works on a local copy whose ids differ from
// production. Each applicant also gets a full talent profile. Order matters:
// an applicant's id comes from their place in this list, so only append.
import type { FakeTalent } from './fake-talent-data';

export type ApplicantStatus = 'pending' | 'under_review' | 'shortlisted';
export type FakeApplicant = FakeTalent & { job: string; status: ApplicantStatus };

const lang = (language: string, level: string) => ({ language, level });
const GREEK_ENGLISH = [lang('Greek', 'Native'), lang('English', 'Fluent')];

export const FAKE_APPLICANTS: FakeApplicant[] = [
  {
    first: 'Loukas', last: 'Papadopoulos', position: 'Cook', job: 'Cook', status: 'shortlisted',
    profile: {
      headline: 'Cook, Hotel and Taverna Kitchens',
      summary: 'Cook with 7 years in hotel buffets and a busy meze taverna. Fast on the grill and hot line, organised with mise en place and strict on HACCP.',
      yearsOfExperience: 7,
      skills: ['Grill and hot line', 'Cypriot meze', 'Buffet production', 'Mise en place', 'HACCP', 'Stock rotation'],
      experience: [
        { title: 'Cook', employer: '4-star hotel, 250 rooms', location: 'Limassol', period: '2021 - present', highlights: ['Cooks for breakfast and dinner buffets of 400 guests'] },
        { title: 'Grill Cook', employer: 'Meze taverna', location: 'Larnaca', period: '2017 - 2021', highlights: ['Ran the charcoal grill on 200-cover nights'] },
      ],
      education: [{ qualification: 'Diploma in Culinary Arts', institution: 'Higher Hotel Institute of Cyprus', period: '2015 - 2017' }],
      languages: GREEK_ENGLISH,
      certifications: ['HACCP Level 2'],
    },
  },
  {
    first: 'Priya', last: 'Fernando', position: 'Cook', job: 'Cook', status: 'pending',
    profile: {
      headline: 'Commis Cook',
      summary: 'Commis cook with 3 years in resort kitchens across cold, pastry and breakfast sections. Quick learner who keeps the station clean and works well in a large brigade.',
      yearsOfExperience: 3,
      skills: ['Cold kitchen', 'Breakfast and eggs station', 'Salads and starters', 'Food hygiene', 'Knife skills'],
      experience: [
        { title: 'Commis Cook', employer: 'Beach resort', location: 'Paphos', period: '2023 - present', highlights: ['Rotates through 4 kitchen sections'] },
        { title: 'Kitchen Helper', employer: 'Resort hotel', location: 'Colombo', period: '2021 - 2023', highlights: ['Prepared vegetables and salads for 300 covers'] },
      ],
      education: [{ qualification: 'Certificate in Professional Cookery', institution: null, period: '2020 - 2021' }],
      languages: [lang('Sinhala', 'Native'), lang('English', 'Good')],
      certifications: ['Food Safety Level 2'],
    },
  },
  {
    first: 'Svetlana', last: 'Moroz', position: 'Housekeeper', job: 'Housekeeper', status: 'under_review',
    profile: {
      headline: 'Room Attendant and Housekeeper',
      summary: 'Housekeeper with 6 years in 5-star hotels and private villas. Cleans 14 to 16 rooms a shift to inspection standard and handles guest belongings with discretion.',
      yearsOfExperience: 6,
      skills: ['5-star room cleaning', 'Turndown service', 'Laundry and ironing', 'Linen control', 'Minibar checks', 'Cleaning chemicals safety'],
      experience: [
        { title: 'Room Attendant', employer: '5-star hotel', location: 'Limassol', period: '2020 - present', highlights: ['Average inspection score of 97%'] },
        { title: 'Villa Housekeeper', employer: 'Holiday villa company', location: 'Paphos', period: '2018 - 2020', highlights: ['Prepared 12 villas a week for arrivals'] },
      ],
      education: [{ qualification: 'Secondary School Certificate', institution: null, period: null }],
      languages: [lang('Ukrainian', 'Native'), lang('Russian', 'Fluent'), lang('English', 'Basic')],
      certifications: [],
    },
  },
  {
    first: 'Maricel', last: 'Santos', position: 'Housekeeper', job: 'Housekeeper', status: 'pending',
    profile: {
      headline: 'Housekeeper, Hotels and Private Homes',
      summary: 'Housekeeper with 8 years in hotels and private households. Reliable, detail-focused and experienced with laundry, ironing and caring for fine fabrics.',
      yearsOfExperience: 8,
      skills: ['Deep cleaning', 'Laundry and ironing', 'Fine fabrics care', 'Household organisation', 'Guest privacy'],
      experience: [
        { title: 'Housekeeper', employer: 'Private household', location: 'Nicosia', period: '2019 - present', highlights: ['Runs housekeeping for a 6-bedroom home'] },
        { title: 'Room Attendant', employer: 'City hotel', location: 'Manila', period: '2016 - 2019', highlights: ['Cleaned 15 rooms a shift'] },
      ],
      education: [{ qualification: 'Certificate in Housekeeping NC II', institution: null, period: '2016' }],
      languages: [lang('Filipino', 'Native'), lang('English', 'Fluent')],
      certifications: ['Housekeeping NC II'],
    },
  },
  {
    first: 'Eleftheria', last: 'Kyprianou', position: 'Front Desk Agent', job: 'Front Desk Agent', status: 'shortlisted',
    profile: {
      headline: 'Front Desk Agent',
      summary: 'Front desk agent with 4 years in city and resort hotels. Handles up to 120 arrivals a day in Opera PMS, upsells rooms and resolves complaints calmly in 3 languages.',
      yearsOfExperience: 4,
      skills: ['Check-in and check-out', 'Opera PMS', 'Reservations', 'Room upselling', 'Cash handling and night audit', 'Complaint handling'],
      experience: [
        { title: 'Front Desk Agent', employer: '4-star city hotel', location: 'Nicosia', period: '2022 - present', highlights: ['Top room upsell revenue on the team in 2025'] },
        { title: 'Guest Relations Assistant', employer: 'Family resort', location: 'Protaras', period: '2020 - 2022', highlights: ['Welcomed guests and organised excursions'] },
      ],
      education: [{ qualification: 'BA Hospitality Management', institution: null, period: '2016 - 2020' }],
      languages: [...GREEK_ENGLISH, lang('Russian', 'Good')],
      certifications: ['Opera PMS front office certificate'],
    },
  },
  {
    first: 'Tobias', last: 'Lindqvist', position: 'Receptionist', job: 'Front Desk Agent', status: 'pending',
    profile: {
      headline: 'Hotel Receptionist',
      summary: 'Receptionist with 2 years at a boutique hotel front desk. Friendly, well organised and comfortable with booking engines and channel managers.',
      yearsOfExperience: 2,
      skills: ['Guest check-in', 'Booking engines', 'Channel manager', 'Phone and email reservations', 'Concierge requests'],
      experience: [{ title: 'Receptionist', employer: 'Boutique hotel, 40 rooms', location: 'Stockholm', period: '2023 - present', highlights: ['Covers morning and night shifts alone'] }],
      education: [{ qualification: 'Vocational Diploma, Hotel and Tourism', institution: null, period: '2020 - 2023' }],
      languages: [lang('Swedish', 'Native'), lang('English', 'Fluent'), lang('German', 'Intermediate')],
      certifications: [],
    },
  },
  {
    first: 'Charis', last: 'Economou', position: 'Civil Engineer', job: 'Civil Engineer', status: 'under_review',
    profile: {
      headline: 'Civil Engineer, Structural Design',
      summary: 'Civil engineer with 6 years designing reinforced concrete and steel structures for residential and commercial buildings, from concept to building permit drawings.',
      yearsOfExperience: 6,
      skills: ['Structural design', 'Reinforced concrete', 'ETABS', 'AutoCAD', 'Revit', 'Eurocodes', 'Permit drawings'],
      experience: [
        { title: 'Structural Engineer', employer: 'Engineering consultancy', location: 'Limassol', period: '2021 - present', highlights: ['Designed 9 residential buildings up to 12 floors'] },
        { title: 'Junior Civil Engineer', employer: 'Construction company', location: 'Nicosia', period: '2019 - 2021', highlights: ['Prepared bar bending schedules and shop drawings'] },
      ],
      education: [{ qualification: 'MEng Civil Engineering', institution: 'University of Cyprus', period: '2014 - 2019' }],
      languages: GREEK_ENGLISH,
      certifications: ['ETEK registered civil engineer'],
    },
  },
  {
    first: 'Yusuf', last: 'Demir', position: 'Civil Engineer', job: 'Civil Engineer', status: 'pending',
    profile: {
      headline: 'Civil Engineer, Infrastructure',
      summary: 'Civil engineer with 9 years on roads, drainage and water networks. Prepares tender documents and bills of quantities and supervises contractors on site.',
      yearsOfExperience: 9,
      skills: ['Road design', 'Drainage and water networks', 'Civil 3D', 'Bills of quantities', 'Tender documents', 'Site supervision'],
      experience: [
        { title: 'Project Engineer', employer: 'Infrastructure contractor', location: 'Istanbul', period: '2018 - present', highlights: ['Supervised a EUR 12M stormwater network'] },
        { title: 'Site Engineer', employer: 'Road contractor', location: 'Izmir', period: '2015 - 2018', highlights: ['Managed setting out for 18 km of road'] },
      ],
      education: [{ qualification: 'BSc Civil Engineering', institution: null, period: '2011 - 2015' }],
      languages: [lang('Turkish', 'Native'), lang('English', 'Fluent')],
      certifications: [],
    },
  },
  {
    first: 'Marinos', last: 'Hadjigeorgiou', position: 'Site Engineer', job: 'Site Engineer', status: 'shortlisted',
    profile: {
      headline: 'Site Engineer, Residential Construction',
      summary: 'Site engineer with 5 years running residential sites day to day: setting out, quality checks, subcontractor coordination and progress reporting.',
      yearsOfExperience: 5,
      skills: ['Setting out', 'Quality control', 'Subcontractor coordination', 'Health and safety', 'MS Project', 'Daily site reports', 'AutoCAD'],
      experience: [
        { title: 'Site Engineer', employer: 'Residential developer', location: 'Larnaca', period: '2021 - present', highlights: ['Ran 2 apartment blocks of 32 units each'] },
        { title: 'Assistant Site Engineer', employer: 'General contractor', location: 'Limassol', period: '2020 - 2021', highlights: ['Kept the site diary and material logs'] },
      ],
      education: [{ qualification: 'BEng Civil Engineering', institution: 'Frederick University', period: '2016 - 2020' }],
      languages: GREEK_ENGLISH,
      certifications: ['Construction site safety course'],
    },
  },
  {
    first: 'Christos', last: 'Panagi', position: 'Sales Representative', job: 'Sales Representative', status: 'under_review',
    profile: {
      headline: 'Field Sales Representative, FMCG',
      summary: 'Sales representative with 6 years covering supermarkets, kiosks and hotels for a food distributor. Opens new accounts, grows existing ones and hits monthly targets.',
      yearsOfExperience: 6,
      skills: ['Territory management', 'Key accounts', 'Order taking', 'Merchandising', 'Negotiation', 'CRM', 'Driving licence'],
      experience: [
        { title: 'Sales Representative', employer: 'Food distributor', location: 'Limassol and Paphos', period: '2020 - present', highlights: ['Grew territory sales by 18% in 2025', 'Manages 140 active accounts'] },
        { title: 'Merchandiser', employer: 'Beverage company', location: 'Nicosia', period: '2018 - 2020', highlights: ['Set up promotional displays in 30 stores'] },
      ],
      education: [{ qualification: 'Diploma in Business Studies', institution: null, period: '2016 - 2018' }],
      languages: GREEK_ENGLISH,
      certifications: [],
    },
  },
  {
    first: 'Laura', last: 'Schneider', position: 'Sales Representative', job: 'Sales Representative', status: 'pending',
    profile: {
      headline: 'B2B Sales Representative',
      summary: 'B2B sales representative with 4 years selling office supplies and equipment. Strong at cold calling, demos and closing, with a steady pipeline in the CRM.',
      yearsOfExperience: 4,
      skills: ['B2B sales', 'Cold calling', 'Product demos', 'Pipeline management', 'HubSpot CRM', 'Contract negotiation'],
      experience: [{ title: 'Sales Representative', employer: 'Office equipment supplier', location: 'Munich', period: '2022 - present', highlights: ['Closed EUR 480,000 in new business in 2025'] }],
      education: [{ qualification: 'BA Business Administration', institution: null, period: '2018 - 2022' }],
      languages: [lang('German', 'Native'), lang('English', 'Fluent')],
      certifications: [],
    },
  },
  {
    first: 'Andreas', last: 'Kouppis', position: 'Driver', job: 'Driver & Messenger / Courier', status: 'shortlisted',
    profile: {
      headline: 'Driver and Courier',
      summary: 'Driver and courier with 9 years delivering documents and parcels for law firms, banks and a logistics company. Knows every district in Nicosia and Limassol and keeps a clean record.',
      yearsOfExperience: 9,
      skills: ['Document and parcel delivery', 'Route planning', 'Bank and government errands', 'Delivery records', 'Vehicle checks'],
      experience: [
        { title: 'Messenger and Driver', employer: 'Law firm', location: 'Nicosia', period: '2019 - present', highlights: ['Handles court, bank and registrar errands daily'] },
        { title: 'Courier', employer: 'Courier company', location: 'Limassol', period: '2016 - 2019', highlights: ['Made about 60 deliveries a day'] },
      ],
      education: [{ qualification: 'Lyceum Leaving Certificate', institution: null, period: null }],
      languages: [lang('Greek', 'Native'), lang('English', 'Good')],
      certifications: ['Driving licence, categories B and C'],
    },
  },
  {
    first: 'Arjun', last: 'Sharma', position: 'Driver', job: 'Driver & Messenger / Courier', status: 'pending',
    profile: {
      headline: 'Delivery Driver',
      summary: 'Delivery driver with 4 years on van routes for food and retail deliveries. Punctual, careful with goods and comfortable with handheld scanners.',
      yearsOfExperience: 4,
      skills: ['Van driving', 'Loading and unloading', 'Handheld scanners', 'Proof of delivery', 'Customer service'],
      experience: [{ title: 'Delivery Driver', employer: 'Grocery delivery company', location: 'Larnaca', period: '2022 - present', highlights: ['On-time delivery rate of 98%'] }],
      education: [{ qualification: 'Higher Secondary Certificate', institution: null, period: null }],
      languages: [lang('Hindi', 'Native'), lang('English', 'Good')],
      certifications: ['Driving licence, category B'],
    },
  },
  {
    first: 'Myria', last: 'Charalambidou', position: 'Assistant Accountant', job: 'Assistant Accountant & Purchasing Officer', status: 'under_review',
    profile: {
      headline: 'Assistant Accountant and Purchasing Officer',
      summary: 'Assistant accountant with 5 years in a hotel and a wholesaler, also handling purchasing. Processes payables and receivables, reconciles banks and negotiates with suppliers.',
      yearsOfExperience: 5,
      skills: ['Accounts payable and receivable', 'Bank reconciliations', 'Purchase orders', 'Supplier negotiation', 'Inventory control', 'Priority ERP', 'Excel'],
      experience: [
        { title: 'Assistant Accountant and Purchasing', employer: 'Hotel, 180 rooms', location: 'Ayia Napa', period: '2022 - present', highlights: ['Cut food purchasing costs by 7% through supplier tenders'] },
        { title: 'Accounts Assistant', employer: 'Wholesaler', location: 'Larnaca', period: '2020 - 2022', highlights: ['Processed about 400 invoices a month'] },
      ],
      education: [{ qualification: 'BSc Accounting and Finance', institution: 'University of Nicosia', period: '2016 - 2020' }],
      languages: GREEK_ENGLISH,
      certifications: ['ACCA, 9 of 13 papers passed'],
    },
  },
  {
    first: 'Stavroula', last: 'Ioannidou', position: 'Accountant', job: 'ACCOUNTANT', status: 'shortlisted',
    profile: {
      headline: 'Chartered Accountant (ACCA)',
      summary: 'ACCA accountant with 8 years in audit and in-house finance. Prepares IFRS statements, runs month-end close and VAT, and supervises a small accounts team.',
      yearsOfExperience: 8,
      skills: ['IFRS reporting', 'Month-end close', 'VAT returns', 'Budgeting', 'Payroll', 'SAP', 'Excel'],
      experience: [
        { title: 'Senior Accountant', employer: 'Hotel group', location: 'Limassol', period: '2021 - present', highlights: ['Shortened month-end close from 10 to 6 days', 'Leads a team of 3'] },
        { title: 'Audit Senior', employer: 'Audit firm', location: 'Nicosia', period: '2017 - 2021', highlights: ['Audited 25 companies a year in hospitality and shipping'] },
      ],
      education: [{ qualification: 'BSc Accounting', institution: 'University of Cyprus', period: '2013 - 2017' }],
      languages: GREEK_ENGLISH,
      certifications: ['ACCA member'],
    },
  },
  {
    first: 'Olena', last: 'Shevchenko', position: 'Executive Housekeeper', job: 'Executive Housekeeper & Receptionist- Dual Role', status: 'under_review',
    profile: {
      headline: 'Executive Housekeeper with Front Desk Experience',
      summary: 'Executive housekeeper with 10 years in boutique and resort hotels, who also covers reception shifts. Manages budgets, suppliers and room quality audits.',
      yearsOfExperience: 10,
      skills: ['Housekeeping management', 'Budgets and suppliers', 'Quality audits', 'Staff rostering', 'Check-in and check-out', 'Opera PMS'],
      experience: [
        { title: 'Executive Housekeeper', employer: 'Boutique hotel, 60 rooms', location: 'Paphos', period: '2019 - present', highlights: ['Manages 12 staff', 'Covers 2 reception shifts a week'] },
        { title: 'Housekeeping Supervisor', employer: 'Resort hotel', location: 'Odesa', period: '2015 - 2019', highlights: ['Inspected 80 rooms a day'] },
      ],
      education: [{ qualification: 'Diploma in Hotel Management', institution: null, period: '2012 - 2015' }],
      languages: [lang('Ukrainian', 'Native'), lang('English', 'Good'), lang('Russian', 'Fluent')],
      certifications: [],
    },
  },
  {
    first: 'Agnieszka', last: 'Nowak', position: 'Housekeeping Supervisor', job: 'Housekeeping & Floor Supervisor', status: 'shortlisted',
    profile: {
      headline: 'Housekeeping and Floor Supervisor',
      summary: 'Housekeeping supervisor with 7 years leading room attendants in large resorts. Inspects rooms, trains new staff and keeps linen and amenity stock under control.',
      yearsOfExperience: 7,
      skills: ['Room inspections', 'Staff training', 'Rostering', 'Linen and amenities stock', 'Lost and found', 'Opera PMS housekeeping'],
      experience: [
        { title: 'Floor Supervisor', employer: 'Resort hotel, 400 rooms', location: 'Limassol', period: '2020 - present', highlights: ['Supervises 18 room attendants on 3 floors'] },
        { title: 'Room Attendant', employer: 'City hotel', location: 'Krakow', period: '2017 - 2020', highlights: ['Promoted to trainer after 1 year'] },
      ],
      education: [{ qualification: 'Vocational Diploma, Hotel Services', institution: null, period: '2014 - 2017' }],
      languages: [lang('Polish', 'Native'), lang('English', 'Good')],
      certifications: [],
    },
  },
  {
    first: 'Dmitri', last: 'Orlov', position: 'Real Estate Sales Executive', job: 'Real Estate Sales Executive', status: 'pending',
    profile: {
      headline: 'Real Estate Sales Executive, International Buyers',
      summary: 'Real estate sales executive with 6 years selling new-build apartments to international buyers. Runs viewings, negotiates offers and works with lawyers through to contract.',
      yearsOfExperience: 6,
      skills: ['Property viewings', 'Negotiation', 'Lead follow-up', 'CRM', 'Sales contracts', 'Market knowledge of Limassol'],
      experience: [{ title: 'Sales Executive', employer: 'Property developer', location: 'Limassol', period: '2020 - present', highlights: ['Sold 46 units worth EUR 31M'] }],
      education: [{ qualification: 'BA Economics', institution: null, period: '2012 - 2016' }],
      languages: [lang('Russian', 'Native'), lang('English', 'Fluent'), lang('Greek', 'Basic')],
      certifications: ['Licensed real estate agent'],
    },
  },
  {
    first: 'Konstantinos', last: 'Mavrou', position: 'Car Sales Executive', job: 'Car Sales Executive', status: 'under_review',
    profile: {
      headline: 'Car Sales Executive',
      summary: 'Car sales executive with 5 years at a multi-brand dealership. Sells new and used cars, arranges finance and insurance, and keeps buyers coming back.',
      yearsOfExperience: 5,
      skills: ['New and used car sales', 'Test drives', 'Finance and insurance products', 'Trade-in valuation', 'CRM', 'After-sales follow-up'],
      experience: [{ title: 'Sales Executive', employer: 'Car dealership', location: 'Nicosia', period: '2021 - present', highlights: ['Averages 14 cars sold a month', 'Salesperson of the year 2024'] }],
      education: [{ qualification: 'Diploma in Marketing', institution: null, period: '2017 - 2019' }],
      languages: GREEK_ENGLISH,
      certifications: [],
    },
  },
  {
    first: 'Rebecca', last: 'Hughes', position: 'Personal Assistant', job: 'Personal Assistant to the General Manager', status: 'shortlisted',
    profile: {
      headline: 'Personal Assistant to Senior Management',
      summary: 'Personal assistant with 9 years supporting general managers and directors. Runs diaries, travel and board papers, and handles confidential matters with discretion.',
      yearsOfExperience: 9,
      skills: ['Diary management', 'Travel bookings', 'Board papers and minutes', 'Confidential correspondence', 'Event planning', 'MS Office'],
      experience: [
        { title: 'PA to the General Manager', employer: 'Hotel, 300 rooms', location: 'Limassol', period: '2020 - present', highlights: ['Organises monthly owner meetings'] },
        { title: 'Executive Assistant', employer: 'Shipping company', location: 'London', period: '2016 - 2020', highlights: ['Supported 2 directors across 3 time zones'] },
      ],
      education: [{ qualification: 'BA English and Business', institution: null, period: '2012 - 2015' }],
      languages: [lang('English', 'Native'), lang('Greek', 'Intermediate')],
      certifications: [],
    },
  },
];
