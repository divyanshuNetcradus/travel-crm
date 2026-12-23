import type {
  AppNotification,
  AuditEntry,
  Customer,
  DB,
  Deposit,
  Driver,
  Expense,
  ExpenseCategory,
  ExpenseStatus,
  Payment,
  PayMode,
  Settlement,
  Trip,
  TripStatus,
  TripType,
  Vehicle,
} from './types';
import { addDays, isoDate } from '../lib/format';
import { place, roadKm, travelMinutes } from '../lib/geo';

export const DB_VERSION = 3;

/* ------------------------------------------------------------------ */
/* time helpers — every record is placed relative to the moment seeded */
/* ------------------------------------------------------------------ */

function mk(now: Date) {
  const day = (offset: number) => isoDate(addDays(now, offset));
  const at = (offset: number, hhmm: string) => {
    const d = addDays(now, offset);
    const [h, m] = hhmm.split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const plusMin = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
  const hhmm = (d: Date | string) => {
    const x = typeof d === 'string' ? new Date(d) : d;
    return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  };
  return { day, at, ago, plusMin, hhmm };
}

/* ------------------------------------------------------------------ */
/* master data                                                         */
/* ------------------------------------------------------------------ */

const DRIVERS: Omit<Driver, 'joined' | 'licenseExpiry'>[] = [
  { id: 'd1', name: 'Ramesh Kumar Saini', phone: '+91 98290 41257', username: 'ramesh.saini', licenseNo: 'RJ14 20110045123', address: '42, Jhotwara Road, Jaipur 302012', idProof: 'Aadhaar •••• 4471', active: true, vehicleId: 'v1', emergencyContact: 'Kamla Saini · +91 94141 20983' },
  { id: 'd2', name: 'Suresh Meena', phone: '+91 94143 77820', username: 'suresh.meena', licenseNo: 'RJ14 20130087340', address: '18, Pratap Nagar, Sanganer, Jaipur 302033', idProof: 'Aadhaar •••• 9025', active: true, vehicleId: 'v2', emergencyContact: 'Rekha Meena · +91 98871 33012' },
  { id: 'd3', name: 'Mahendra Singh Rathore', phone: '+91 99280 15634', username: 'mahendra.rathore', licenseNo: 'RJ14 20090012764', address: '7, Shastri Nagar, Jaipur 302016', idProof: 'Aadhaar •••• 3318', active: true, vehicleId: 'v3', emergencyContact: 'Bhanwar Singh · +91 94606 71245' },
  { id: 'd4', name: 'Vikram Choudhary', phone: '+91 97845 20961', username: 'vikram.choudhary', licenseNo: 'RJ14 20150102291', address: '210, Mansarovar Sector 5, Jaipur 302020', idProof: 'Aadhaar •••• 6604', active: true, vehicleId: 'v4', emergencyContact: 'Sunita Choudhary · +91 97831 55420' },
  { id: 'd5', name: 'Imran Khan', phone: '+91 98875 60342', username: 'imran.khan', licenseNo: 'RJ14 20120066918', address: '33, Ramganj Bazaar, Jaipur 302003', idProof: 'Aadhaar •••• 1187', active: true, vehicleId: 'v5', emergencyContact: 'Shabana Khan · +91 98290 77314' },
  { id: 'd6', name: 'Rajendra Prasad Sharma', phone: '+91 94140 88215', username: 'rajendra.sharma', licenseNo: 'RJ14 20080034557', address: '5, Brahmpuri, Jaipur 302002', idProof: 'Aadhaar •••• 7730', active: true, vehicleId: 'v6', emergencyContact: 'Geeta Sharma · +91 94142 61190' },
  { id: 'd7', name: 'Gopal Lal Yadav', phone: '+91 96940 31178', username: 'gopal.yadav', licenseNo: 'RJ14 20070021843', address: 'Village Bassi, Tehsil Bassi, Jaipur 303301', idProof: 'Aadhaar •••• 2259', active: true, vehicleId: 'v7', emergencyContact: 'Ramprasad Yadav · +91 96360 44021' },
  { id: 'd8', name: 'Harish Jangid', phone: '+91 98293 05517', username: 'harish.jangid', licenseNo: 'RJ14 20140091126', address: '61, Murlipura Scheme, Jaipur 302039', idProof: 'Aadhaar •••• 8842', active: true, vehicleId: 'v8', emergencyContact: 'Pinki Jangid · +91 98292 11867' },
  { id: 'd9', name: 'Mukesh Gurjar', phone: '+91 97729 64403', username: 'mukesh.gurjar', licenseNo: 'RJ14 20160120034', address: '12, Kalwar Road, Jhotwara, Jaipur 302012', idProof: 'Aadhaar •••• 5563', active: true, vehicleId: 'v9', emergencyContact: 'Lalita Gurjar · +91 97726 30915' },
  { id: 'd10', name: 'Sanjay Verma', phone: '+91 94606 12879', username: 'sanjay.verma', licenseNo: 'RJ14 20170143802', address: '9, Durgapura, Tonk Road, Jaipur 302018', idProof: 'Aadhaar •••• 6091', active: true, vehicleId: 'v10', emergencyContact: 'Anita Verma · +91 94610 27753' },
  { id: 'd11', name: 'Arjun Bairwa', phone: '+91 87690 44318', username: 'arjun.bairwa', licenseNo: 'RJ14 20190158847', address: '27, Sanganer Bazaar, Jaipur 302029', idProof: 'Aadhaar •••• 4012', active: true, vehicleId: null, emergencyContact: 'Mohan Bairwa · +91 87642 90021' },
  { id: 'd12', name: 'Dinesh Kumawat', phone: '+91 99503 27746', username: 'dinesh.kumawat', licenseNo: 'RJ14 20100052219', address: '88, Sodala, Jaipur 302006', idProof: 'Aadhaar •••• 9376', active: false, vehicleId: null, emergencyContact: 'Saroj Kumawat · +91 99500 18764' },
];

/** licence expiry offsets (days from today) and joining offsets */
const DRIVER_DATES: Record<string, [number, number]> = {
  d1: [1460, -2190], d2: [910, -1640], d3: [520, -2900], d4: [1220, -1100], d5: [760, -1830],
  d6: [395, -3300], d7: [640, -3650], d8: [20, -1280], d9: [1730, -720], d10: [2010, -540],
  d11: [2380, -150], d12: [-34, -2400],
};

type VSeed = Omit<Vehicle, 'docs' | 'maintenance'> & {
  docOffsets: [number, number, number, number, number]; // RC, Insurance, Permit, PUC, Fitness
  service: [number, string, number, number, string][]; // dayOffset, type, odo, cost, workshop
};

const VEHICLES: VSeed[] = [
  { id: 'v1', reg: 'RJ14 TA 4521', make: 'Toyota', model: 'Innova Crysta 2.4 GX', type: 'SUV', seats: 7, fuel: 'Diesel', year: 2022, colour: 'Silver', driverId: 'd1', manualStatus: 'active', odometer: 84210, nextServiceKm: 90000, base: { lat: 26.9218, lng: 75.7972, label: 'Office yard, Sindhi Camp' },
    docOffsets: [3240, 214, 488, 96, 640], service: [[-41, 'Periodic service (80,000 km)', 80120, 14850, 'Prerna Toyota, Ajmer Road'], [-120, 'Front tyres replaced', 71840, 18400, 'Gupta Tyres, MI Road']] },
  { id: 'v2', reg: 'RJ14 TB 7783', make: 'Maruti Suzuki', model: 'Dzire Tour S', type: 'Sedan', seats: 4, fuel: 'CNG', year: 2021, colour: 'White', driverId: 'd2', manualStatus: 'active', odometer: 118430, nextServiceKm: 120000, base: { lat: 26.9196, lng: 75.7878, label: 'Jaipur Junction taxi stand' },
    docOffsets: [2890, 12, 301, 44, 410], service: [[-28, 'Periodic service + CNG kit check', 110220, 6900, 'Rajasthan Motors, Sitapura']] },
  { id: 'v3', reg: 'RJ14 TC 1209', make: 'Toyota', model: 'Etios Liva Cross', type: 'Sedan', seats: 4, fuel: 'Diesel', year: 2019, colour: 'Grey', driverId: 'd3', manualStatus: 'maintenance', odometer: 196780, nextServiceKm: 197000, base: { lat: 26.7807, lng: 75.8264, label: 'Sitapura workshop' },
    docOffsets: [1820, 156, 92, 18, 40], service: [[-3, 'Clutch overhaul (in progress)', 196780, 0, 'Sitapura Auto Works'], [-96, 'Periodic service', 186400, 7300, 'Sitapura Auto Works']] },
  { id: 'v4', reg: 'RJ14 TD 6640', make: 'Maruti Suzuki', model: 'Ertiga Tour M', type: 'SUV', seats: 6, fuel: 'CNG', year: 2023, colour: 'Pearl White', driverId: 'd4', manualStatus: 'active', odometer: 46315, nextServiceKm: 50000, base: { lat: 26.8549, lng: 75.7613, label: 'Mansarovar parking' },
    docOffsets: [3560, 301, 640, 120, 900], service: [[-55, 'Periodic service (40,000 km)', 40100, 5400, 'Rajasthan Motors, Sitapura']] },
  { id: 'v5', reg: 'RJ14 TE 3318', make: 'Force', model: 'Traveller 3700 (12+D)', type: 'Tempo Traveller', seats: 12, fuel: 'Diesel', year: 2021, colour: 'White', driverId: 'd5', manualStatus: 'active', odometer: 152660, nextServiceKm: 160000, base: { lat: 26.9218, lng: 75.7972, label: 'Office yard, Sindhi Camp' },
    docOffsets: [2700, 188, 350, 62, 230], service: [[-34, 'Periodic service + AC gas refill', 148900, 16200, 'Force Motors Service, VKI']] },
  { id: 'v6', reg: 'RJ14 TF 9025', make: 'Force', model: 'Urbania 3615WB (17 seater)', type: 'Tempo Traveller', seats: 17, fuel: 'Diesel', year: 2024, colour: 'Ivory', driverId: 'd6', manualStatus: 'active', odometer: 38940, nextServiceKm: 40000, base: { lat: 26.9218, lng: 75.7972, label: 'Office yard, Sindhi Camp' },
    docOffsets: [4100, 420, 700, -3, 1300], service: [[-62, 'First free service', 30120, 0, 'Force Motors Service, VKI']] },
  { id: 'v7', reg: 'RJ14 PB 2211', make: 'Tata', model: 'Starbus Ultra 35-seater', type: 'Bus', seats: 35, fuel: 'Diesel', year: 2020, colour: 'Maroon / White', driverId: 'd7', manualStatus: 'active', odometer: 214500, nextServiceKm: 220000, base: { lat: 26.8931, lng: 75.7456, label: 'Bus depot, Ajmer Road' },
    docOffsets: [2400, 96, 140, 30, 75], service: [[-5, 'Wiper blades & coolant top-up', 214380, 650, 'On road – Bassi'], [-70, 'Major service + brake liners', 205200, 32600, 'Tata Motors, Bagru']] },
  { id: 'v8', reg: 'RJ14 TG 5587', make: 'Honda', model: 'Amaze VX', type: 'Sedan', seats: 4, fuel: 'Petrol', year: 2022, colour: 'Lunar Silver', driverId: 'd8', manualStatus: 'active', odometer: 71230, nextServiceKm: 80000, base: { lat: 26.8242, lng: 75.8122, label: 'Jaipur Airport taxi bay' },
    docOffsets: [3100, 260, 520, 88, 700], service: [[-48, 'Periodic service', 70050, 5900, 'Honda Cars, Tonk Road']] },
  { id: 'v9', reg: 'RJ14 TH 8102', make: 'Toyota', model: 'Innova Crysta 2.4 VX', type: 'SUV', seats: 7, fuel: 'Diesel', year: 2023, colour: 'Attitude Black', driverId: 'd9', manualStatus: 'active', odometer: 58775, nextServiceKm: 60000, base: { lat: 26.9118, lng: 75.7426, label: 'Vaishali Nagar' },
    docOffsets: [3700, 330, 25, 101, 1000], service: [[-37, 'Periodic service (50,000 km)', 50180, 13200, 'Prerna Toyota, Ajmer Road']] },
  { id: 'v10', reg: 'RJ14 TJ 4470', make: 'Kia', model: 'Carens Premium', type: 'SUV', seats: 6, fuel: 'Diesel', year: 2024, colour: 'Glacier White', driverId: 'd10', manualStatus: 'active', odometer: 22610, nextServiceKm: 25000, base: { lat: 26.8549, lng: 75.8243, label: 'Malviya Nagar' },
    docOffsets: [4300, 500, 820, 140, 1400], service: [[-90, 'First service (10,000 km)', 10150, 0, 'Kia Jaipur, Tonk Road']] },
];

const CUSTOMERS: [string, string, string, Customer['kind'], string, string?][] = [
  ['Ananya Iyer', '+91 98450 22781', 'Bengaluru', 'Individual', 'ananya.iyer@gmail.com', 'Prefers Innova; travels with elderly parents'],
  ['Rohit Malhotra', '+91 98110 64532', 'New Delhi', 'Individual', 'rohit.malhotra@outlook.com'],
  ['Priya Agarwal', '+91 94140 51290', 'Jaipur', 'Individual', 'priya.agarwal87@gmail.com', 'Regular airport transfers'],
  ['Karan Mehta', '+91 98200 37419', 'Mumbai', 'Individual', 'karan.m@yahoo.in'],
  ['Neha Joshi', '+91 99290 18843', 'Jaipur', 'Individual', 'neha.joshi@gmail.com'],
  ['Amit Khandelwal', '+91 98281 70026', 'Jaipur', 'Individual', 'amit.khandelwal@gmail.com', 'Pays cash on drop'],
  ['Sunita Rao', '+91 99860 42157', 'Hyderabad', 'Individual', 'sunita.rao@gmail.com'],
  ['Deepak Bansal', '+91 98720 55314', 'Chandigarh', 'Individual', 'deepak.bansal@gmail.com', 'Family group bookings'],
  ['Kavya Reddy', '+91 99000 81624', 'Hyderabad', 'Individual', 'kavya.reddy@gmail.com'],
  ['Arvind Nair', '+91 98470 29938', 'Kochi', 'Individual', 'arvind.nair@gmail.com'],
  ['Meera Kapoor', '+91 98102 47765', 'Gurugram', 'Individual', 'meera.kapoor@gmail.com'],
  ['Siddharth Jain', '+91 94133 60218', 'Jaipur', 'Individual', 'sid.jain@gmail.com'],
  ['Pooja Bhatt', '+91 98250 71409', 'Ahmedabad', 'Corporate', 'pooja@navrangevents.in', 'Navrang Events – monthly invoice billing'],
  ['Rahul Desai', '+91 98190 33572', 'Pune', 'Individual', 'rahul.desai@gmail.com'],
  ['Vivek Tiwari', '+91 94150 26681', 'Lucknow', 'Individual', 'vivek.tiwari@gmail.com'],
  ['Pinkcity Corporate Services Pvt Ltd', '+91 141 401 2290', 'Jaipur', 'Corporate', 'admin@pinkcitycorp.in', 'Staff movement contract – GST invoice required'],
  ['Aravali Heritage Resorts', '+91 141 255 0187', 'Jaipur', 'Corporate', 'concierge@aravaliheritage.in', 'Guest transfers; resort pays balance on invoice'],
  ['Sunrise Wedding Planners', '+91 98291 90034', 'Jaipur', 'Corporate', 'bookings@sunriseweddings.in', 'Bulk bus bookings for wedding season'],
  ['Harpreet Kaur', '+91 98140 26753', 'Amritsar', 'Individual', 'harpreet.kaur@gmail.com'],
  ['Fatima Sheikh', '+91 98330 61428', 'Mumbai', 'Individual', 'fatima.sheikh@gmail.com'],
];

/* ------------------------------------------------------------------ */
/* trips                                                               */
/* ------------------------------------------------------------------ */

type PaySeed = [PayMode, number, number, boolean?]; // mode, amount, minutes after trip start (neg = before), verified
interface TripSeed {
  n: number;
  when: { day: number; time: string } | { agoMin: number } | { inMin: number };
  c: number; // customer index (1-based)
  d: string;
  v: string;
  from: string;
  to: string;
  type: TripType;
  pax: number;
  fare: number;
  status: TripStatus;
  pays?: PaySeed[];
  notes?: string;
  dueNote?: string;
  cancelReason?: string;
}

const T: TripSeed[] = [
  // ---------- settled (closed in earlier settlement cycles)
  { n: 1, when: { day: -20, time: '09:00' }, c: 1, d: 'd1', v: 'v1', from: 'Jaipur Airport (JAI)', to: 'Udaipur – City Palace', type: 'Outstation', pax: 4, fare: 9800, status: 'settled', pays: [['UPI', 9800, 560, true]], notes: 'Senior citizens – needs frequent stops' },
  { n: 2, when: { day: -19, time: '07:30' }, c: 5, d: 'd2', v: 'v2', from: 'C-Scheme', to: 'Ajmer Sharif Dargah', type: 'Round trip', pax: 3, fare: 4200, status: 'settled', pays: [['Cash', 4200, 520]] },
  { n: 3, when: { day: -18, time: '05:45' }, c: 16, d: 'd5', v: 'v5', from: 'Jaipur City', to: 'Delhi IGI Airport T3', type: 'One-way', pax: 11, fare: 14500, status: 'settled', pays: [['UPI', 14500, 420, true]], notes: 'Corporate staff movement – GST invoice' },
  { n: 4, when: { day: -16, time: '10:00' }, c: 3, d: 'd3', v: 'v3', from: 'Malviya Nagar', to: 'Amer Fort', type: 'Local', pax: 2, fare: 2800, status: 'settled', pays: [['Cash', 2800, 360]], notes: '8 hr / 80 km city sightseeing package' },
  { n: 5, when: { day: -15, time: '05:00' }, c: 8, d: 'd6', v: 'v6', from: 'Jaipur City', to: 'Agra – Taj East Gate', type: 'Round trip', pax: 15, fare: 18500, status: 'settled', pays: [['Cash', 10000, 900], ['UPI', 8500, 905, true]] },
  { n: 6, when: { day: -13, time: '06:30' }, c: 1, d: 'd1', v: 'v1', from: 'Jaipur City', to: 'Khatu Shyam Ji', type: 'Round trip', pax: 5, fare: 3800, status: 'settled', pays: [['UPI', 3800, 470, true]] },
  { n: 7, when: { day: -12, time: '08:00' }, c: 18, d: 'd7', v: 'v7', from: 'Jaipur City', to: 'Pushkar', type: 'One-way', pax: 32, fare: 26000, status: 'settled', pays: [['UPI', 15000, -1440, true], ['UPI', 11000, 260, true]], notes: 'Baraat movement – Bansal–Gupta wedding' },
  { n: 8, when: { day: -10, time: '13:15' }, c: 10, d: 'd8', v: 'v8', from: 'Jaipur Junction Railway Station', to: 'Sawai Madhopur (Ranthambore)', type: 'One-way', pax: 2, fare: 6500, status: 'settled', pays: [['Cash', 6500, 230]] },
  { n: 9, when: { day: -9, time: '06:00' }, c: 2, d: 'd9', v: 'v9', from: 'Vaishali Nagar', to: 'Jodhpur – Clock Tower', type: 'Outstation', pax: 4, fare: 8900, status: 'settled', pays: [['UPI', 8900, 400, true]] },

  // ---------- cancelled
  { n: 10, when: { day: -7, time: '07:00' }, c: 19, d: 'd8', v: 'v8', from: 'Jaipur City', to: 'Mathura – Krishna Janmabhoomi', type: 'One-way', pax: 3, fare: 7200, status: 'cancelled', cancelReason: 'Customer postponed travel – will rebook in January' },

  // ---------- completed, awaiting settlement
  { n: 11, when: { day: -6, time: '06:15' }, c: 11, d: 'd1', v: 'v1', from: 'Jaipur City', to: 'Connaught Place', type: 'One-way', pax: 3, fare: 7800, status: 'completed', pays: [['UPI', 7800, 380, false]] },
  { n: 12, when: { day: -5, time: '22:40' }, c: 4, d: 'd11', v: 'v2', from: 'Jaipur Airport (JAI)', to: 'C-Scheme', type: 'Local', pax: 1, fare: 1200, status: 'completed', pays: [['Cash', 1200, 35]], notes: 'Late-night arrival, relief driver on duty' },
  { n: 13, when: { day: -4, time: '07:00' }, c: 17, d: 'd5', v: 'v5', from: 'Jaipur Airport (JAI)', to: 'Sawai Madhopur (Ranthambore)', type: 'One-way', pax: 11, fare: 12800, status: 'completed', pays: [['UPI', 8000, 240, true]], dueNote: 'Balance ₹4,800 payable by resort accounts against invoice' },
  { n: 14, when: { day: -3, time: '06:00' }, c: 6, d: 'd4', v: 'v4', from: 'Jaipur City', to: 'Salasar Balaji', type: 'Round trip', pax: 5, fare: 5200, status: 'completed', pays: [['Cash', 5200, 610]] },
  { n: 15, when: { day: -2, time: '05:30' }, c: 13, d: 'd6', v: 'v6', from: 'Jaipur City', to: 'Agra – Taj East Gate', type: 'One-way', pax: 14, fare: 17500, status: 'completed', dueNote: 'Corporate account – to be billed on monthly invoice' },
  { n: 16, when: { day: -1, time: '06:30' }, c: 12, d: 'd9', v: 'v9', from: 'Vaishali Nagar', to: 'Chittorgarh Fort', type: 'Outstation', pax: 4, fare: 7600, status: 'completed', pays: [['UPI', 7600, 330, false]] },
  { n: 17, when: { agoMin: 330 }, c: 7, d: 'd8', v: 'v8', from: 'C-Scheme', to: 'Jaipur Airport (JAI)', type: 'Local', pax: 2, fare: 950, status: 'completed', pays: [['Cash', 950, 32]] },

  // ---------- on the road right now
  { n: 18, when: { agoMin: 215 }, c: 14, d: 'd1', v: 'v1', from: 'Jaipur City', to: 'Delhi IGI Airport T3', type: 'One-way', pax: 3, fare: 7800, status: 'started', notes: 'Flight AI-2834 at 19:10 – reach by 4:30 pm' },
  { n: 19, when: { agoMin: 290 }, c: 9, d: 'd5', v: 'v5', from: 'Jaipur City', to: 'Udaipur – City Palace', type: 'Outstation', pax: 10, fare: 16500, status: 'started', notes: '3-day Udaipur package, return on Friday' },
  { n: 20, when: { agoMin: 75 }, c: 20, d: 'd10', v: 'v10', from: 'Hawa Mahal, Badi Chaupar', to: 'Pushkar', type: 'One-way', pax: 4, fare: 4600, status: 'started', pays: [['UPI', 2000, -10, false]], notes: 'Advance ₹2,000 taken at pickup' },

  // ---------- assigned / upcoming
  { n: 21, when: { inMin: 150 }, c: 15, d: 'd2', v: 'v2', from: 'Jaipur Junction Railway Station', to: 'Amer Fort', type: 'Local', pax: 2, fare: 1800, status: 'assigned' },
  { n: 22, when: { inMin: 390 }, c: 3, d: 'd9', v: 'v9', from: 'Malviya Nagar', to: 'Jaipur Airport (JAI)', type: 'Local', pax: 1, fare: 900, status: 'assigned', notes: 'IndiGo 6E-512 at 21:40' },
  { n: 23, when: { day: 1, time: '06:00' }, c: 18, d: 'd7', v: 'v7', from: 'Jaipur City', to: 'Udaipur – City Palace', type: 'One-way', pax: 34, fare: 38000, status: 'assigned', notes: 'Destination wedding – Mehta family' },
  { n: 24, when: { day: 2, time: '07:00' }, c: 16, d: 'd6', v: 'v6', from: 'Jaipur City', to: 'Gurugram Cyber City', type: 'One-way', pax: 14, fare: 15500, status: 'assigned' },
  { n: 25, when: { day: 3, time: '05:30' }, c: 10, d: 'd4', v: 'v4', from: 'Jaipur City', to: 'Bikaner – Junagarh Fort', type: 'Outstation', pax: 4, fare: 9600, status: 'assigned' },
];

/** settlement cycles closed in the past: [driverId, tripNumbers, mode of deposit] */
const SETTLED_CYCLES: [string, number[], PayMode][] = [
  ['d1', [1], 'UPI'],
  ['d2', [2], 'Cash'],
  ['d5', [3], 'UPI'],
  ['d3', [4], 'Cash'],
  ['d1', [6], 'Cash'],
  ['d6', [5], 'Cash'],
  ['d7', [7], 'UPI'],
  ['d8', [8], 'Cash'],
  ['d9', [9], 'UPI'],
];

/* expenses: [trip n | null, driver, category, amount, status, description, minutes after trip start | day offset, extra] */
type ExSeed = {
  trip: number | null;
  d: string;
  cat: ExpenseCategory;
  amt: number;
  st: ExpenseStatus;
  desc: string;
  after?: number;
  day?: number;
  proof?: boolean;
  reason?: string;
  thread?: [('admin' | 'driver'), string][];
  approved?: number;
};

const E: ExSeed[] = [
  { trip: 1, d: 'd1', cat: 'Fuel', amt: 3200, st: 'approved', desc: 'Diesel 34.2 L – HP, Kishangarh bypass', after: 150 },
  { trip: 1, d: 'd1', cat: 'Toll', amt: 685, st: 'approved', desc: 'FASTag tolls – NH48 (4 plazas)', after: 300 },
  { trip: 1, d: 'd1', cat: 'Food', amt: 250, st: 'approved', desc: 'Lunch – Bhilwara highway dhaba', after: 240, proof: false },
  { trip: 1, d: 'd1', cat: 'Driver allowance', amt: 500, st: 'approved', desc: 'Night halt allowance – Udaipur', after: 600, proof: false },
  { trip: 2, d: 'd2', cat: 'Fuel', amt: 1650, st: 'approved', desc: 'CNG refill + top-up – Ajmer Road', after: 60 },
  { trip: 2, d: 'd2', cat: 'Toll', amt: 390, st: 'approved', desc: 'Kishangarh toll – return journey', after: 120 },
  { trip: 3, d: 'd5', cat: 'Fuel', amt: 4800, st: 'approved', desc: 'Diesel 51 L – IOCL, Shahpura', after: 90 },
  { trip: 3, d: 'd5', cat: 'Toll', amt: 1145, st: 'approved', desc: 'NH48 tolls – Shahjahanpur, Kherki Daula', after: 260 },
  { trip: 3, d: 'd5', cat: 'Parking', amt: 200, st: 'approved', desc: 'IGI T3 drop zone parking', after: 400 },
  { trip: 3, d: 'd5', cat: 'Food', amt: 300, st: 'approved', desc: 'Breakfast – Behror midway', after: 150, proof: false },
  { trip: 3, d: 'd5', cat: 'Driver allowance', amt: 600, st: 'approved', desc: 'Outstation allowance – Delhi', after: 420, proof: false },
  { trip: 4, d: 'd3', cat: 'Parking', amt: 120, st: 'approved', desc: 'Amer Fort parking', after: 60 },
  { trip: 4, d: 'd3', cat: 'Fuel', amt: 900, st: 'approved', desc: 'Diesel 9.6 L – city', after: 20 },
  { trip: 5, d: 'd6', cat: 'Fuel', amt: 6200, st: 'approved', desc: 'Diesel 66 L – Dausa & Bharatpur', after: 100 },
  { trip: 5, d: 'd6', cat: 'Toll', amt: 1480, st: 'approved', desc: 'Jaipur–Agra NH21 tolls (both ways)', after: 300 },
  { trip: 5, d: 'd6', cat: 'Food', amt: 450, st: 'rejected', desc: 'Lunch for driver & helper', after: 330, reason: 'Driver allowance for this trip already covers meals. Helper food is not reimbursable.' },
  { trip: 5, d: 'd6', cat: 'Driver allowance', amt: 800, st: 'approved', desc: 'Outstation allowance – Agra', after: 700, proof: false },
  { trip: 5, d: 'd6', cat: 'Parking', amt: 300, st: 'approved', desc: 'Taj East Gate bus parking', after: 320 },
  { trip: 6, d: 'd1', cat: 'Fuel', amt: 1500, st: 'approved', desc: 'Diesel 16 L – Chomu', after: 40 },
  { trip: 6, d: 'd1', cat: 'Food', amt: 180, st: 'approved', desc: 'Tea & snacks – Ringas', after: 200, proof: false },
  { trip: 7, d: 'd7', cat: 'Fuel', amt: 7400, st: 'approved', desc: 'Diesel 79 L – depot pump', after: -30 },
  { trip: 7, d: 'd7', cat: 'Toll', amt: 920, st: 'approved', desc: 'Bus toll – Kishangarh', after: 90 },
  { trip: 7, d: 'd7', cat: 'Parking', amt: 500, st: 'approved', desc: 'Pushkar bus stand parking (1 day)', after: 240 },
  { trip: 7, d: 'd7', cat: 'Driver allowance', amt: 800, st: 'approved', desc: 'Wedding duty allowance', after: 600, proof: false },
  { trip: 8, d: 'd8', cat: 'Fuel', amt: 2100, st: 'approved', desc: 'Petrol 20.5 L – Dausa', after: 50 },
  { trip: 8, d: 'd8', cat: 'Toll', amt: 240, st: 'approved', desc: 'State highway toll – Lalsot', after: 120 },
  { trip: 9, d: 'd9', cat: 'Fuel', amt: 3400, st: 'approved', desc: 'Diesel 36 L – Beawar', after: 140 },
  { trip: 9, d: 'd9', cat: 'Toll', amt: 610, st: 'approved', desc: 'NH48 / NH62 tolls', after: 220 },
  { trip: 9, d: 'd9', cat: 'Food', amt: 220, st: 'approved', desc: 'Lunch – Pali', after: 260, proof: false },
  // current cycle
  { trip: 11, d: 'd1', cat: 'Fuel', amt: 3100, st: 'approved', desc: 'Diesel 33 L – Behror', after: 120 },
  { trip: 11, d: 'd1', cat: 'Toll', amt: 760, st: 'approved', desc: 'NH48 tolls – Shahjahanpur, Kherki Daula', after: 240 },
  { trip: 11, d: 'd1', cat: 'Food', amt: 260, st: 'approved', desc: 'Lunch – Neemrana', after: 200, proof: false },
  { trip: 11, d: 'd1', cat: 'Parking', amt: 150, st: 'pending', desc: 'Connaught Place multi-level parking', after: 380 },
  { trip: 12, d: 'd11', cat: 'Parking', amt: 80, st: 'approved', desc: 'Airport arrival bay', after: 5 },
  { trip: 13, d: 'd5', cat: 'Fuel', amt: 3900, st: 'approved', desc: 'Diesel 41 L – Tonk Road', after: 30 },
  { trip: 13, d: 'd5', cat: 'Toll', amt: 455, st: 'approved', desc: 'Tonk–Sawai Madhopur tolls', after: 120 },
  { trip: 13, d: 'd5', cat: 'Driver allowance', amt: 600, st: 'pending', desc: 'Night halt – Sawai Madhopur', after: 600, proof: false },
  { trip: 14, d: 'd4', cat: 'Fuel', amt: 2300, st: 'clarification', desc: 'CNG + petrol – Ringas', after: 80, thread: [['admin', 'Bill shows 46 kg CNG but the cylinder holds 12 kg. Please share the second pump slip or correct the amount.']] },
  { trip: 14, d: 'd4', cat: 'Toll', amt: 330, st: 'approved', desc: 'Toll – Sikar bypass', after: 160 },
  { trip: 15, d: 'd6', cat: 'Fuel', amt: 5600, st: 'pending', desc: 'Diesel 59 L – Dausa', after: 90 },
  { trip: 15, d: 'd6', cat: 'Toll', amt: 1480, st: 'pending', desc: 'Jaipur–Agra tolls', after: 280 },
  { trip: 15, d: 'd6', cat: 'Food', amt: 380, st: 'rejected', desc: 'Meals', after: 300, proof: false, reason: 'No bill attached. Please resubmit with the receipt.' },
  { trip: 16, d: 'd9', cat: 'Fuel', amt: 3000, st: 'approved', desc: 'Diesel 32 L – Bhilwara', after: 150 },
  { trip: 16, d: 'd9', cat: 'Toll', amt: 545, st: 'approved', desc: 'NH48 / NH27 tolls', after: 230 },
  { trip: 16, d: 'd9', cat: 'Food', amt: 240, st: 'pending', desc: 'Lunch – Bhilwara', after: 260 },
  { trip: 18, d: 'd1', cat: 'Fuel', amt: 2500, st: 'pending', desc: 'Diesel 26.5 L – Shahpura', after: 95 },
  { trip: 19, d: 'd5', cat: 'Toll', amt: 690, st: 'pending', desc: 'Kishangarh & Bhilwara tolls', after: 200 },
  // not linked to a trip
  { trip: null, d: 'd3', cat: 'Maintenance', amt: 1850, st: 'pending', desc: 'Brake pads replaced before clutch job – paid at workshop', day: -3 },
  { trip: null, d: 'd7', cat: 'Maintenance', amt: 650, st: 'approved', desc: 'Wiper blades & coolant top-up on road', day: -5 },
  { trip: null, d: 'd10', cat: 'Other', amt: 300, st: 'approved', desc: 'Vehicle wash before VIP pickup', day: -2, proof: false },
];

/* ------------------------------------------------------------------ */

function utr(seed: number): string {
  let x = (seed * 2654435761) >>> 0;
  let s = '4';
  for (let i = 0; i < 11; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    s += String(x % 10);
  }
  return s;
}

export function buildSeed(now = new Date()): DB {
  const { day, at, ago, plusMin, hhmm } = mk(now);

  const drivers: Driver[] = DRIVERS.map((d) => ({
    ...d,
    licenseExpiry: day(DRIVER_DATES[d.id][0]),
    joined: day(DRIVER_DATES[d.id][1]),
  }));

  const kinds = ['RC', 'Insurance', 'Permit', 'PUC', 'Fitness'] as const;
  const vehicles: Vehicle[] = VEHICLES.map(({ docOffsets, service, ...v }, i) => ({
    ...v,
    docs: kinds.map((kind, k) => ({
      kind,
      number:
        kind === 'RC' ? v.reg.replace(/ /g, '') :
        kind === 'Insurance' ? `OG-${26 + (k % 2)}-1801-${String(3301 + i * 17).padStart(5, '0')}` :
        kind === 'Permit' ? `RJ/AITP/${2400 + i * 7}` :
        kind === 'PUC' ? `RJ014${String(70021 + i * 113)}` :
        `FC/JPR/${1180 + i * 9}`,
      expiry: day(docOffsets[k]),
    })),
    maintenance: service.map(([off, type, odo, cost, workshop], k) => ({
      id: `m${i + 1}-${k + 1}`,
      date: day(off),
      type,
      odometer: odo,
      cost,
      workshop,
    })),
  }));

  const customers: Customer[] = CUSTOMERS.map(([name, phone, city, kind, email, notes], i) => ({
    id: `c${i + 1}`,
    name,
    phone,
    city,
    kind,
    email,
    notes,
    createdAt: at(-60 + i * 2, '11:00'),
    createdBy: 'Office',
  }));

  const trips: Trip[] = [];
  const payments: Payment[] = [];
  let payN = 0;

  for (const s of T) {
    const from = place(s.from);
    const to = place(s.to);
    const km = roadKm(from, to, s.type === 'Round trip');
    let startISO: string;
    if ('agoMin' in s.when) startISO = ago(s.when.agoMin).toISOString();
    else if ('inMin' in s.when) startISO = new Date(now.getTime() + s.when.inMin * 60_000).toISOString();
    else startISO = at(s.when.day, s.when.time);
    const start = new Date(startISO);
    const travel = travelMinutes(km) + (s.type === 'Round trip' ? 180 : 20);
    const code = `TR-${1200 + s.n}`;
    const id = `t${s.n}`;
    const trip: Trip = {
      id,
      code,
      customerId: `c${s.c}`,
      driverId: s.d,
      vehicleId: s.v,
      pickup: from,
      drop: to,
      date: isoDate(start),
      pickupTime: hhmm(start),
      passengers: s.pax,
      fare: s.fare,
      tripType: s.type,
      notes: s.notes,
      status: s.status,
      distanceKm: km,
      dueNote: s.dueNote,
      createdAt: plusMin(startISO, -60 * 24 * (s.n % 3 === 0 ? 3 : 1) - 120),
      createdBy: 'Office',
    };
    const veh = vehicles.find((v) => v.id === s.v)!;
    if (s.status !== 'assigned' && s.status !== 'cancelled') {
      trip.startedAt = startISO;
      trip.odoStart = veh.odometer - 1800 + s.n * 60;
    }
    if (s.status === 'completed' || s.status === 'settled') {
      trip.completedAt = plusMin(startISO, travel);
      trip.dropTime = hhmm(trip.completedAt);
      trip.odoEnd = (trip.odoStart ?? 0) + km;
    }
    if (s.status === 'cancelled') {
      trip.cancelledAt = plusMin(startISO, -26 * 60);
      trip.cancelReason = s.cancelReason;
    }
    trips.push(trip);

    for (const [mode, amount, afterMin, verified] of s.pays ?? []) {
      payN++;
      const p: Payment = {
        id: `p${payN}`,
        tripId: id,
        driverId: s.d,
        customerId: trip.customerId,
        amount,
        mode,
        at: plusMin(startISO, afterMin),
        verified: mode === 'UPI' ? !!verified : s.status === 'settled',
      };
      if (mode === 'UPI') {
        p.upiRef = utr(payN * 7 + s.n);
        p.proof = { name: `upi-${p.upiRef}.png`, type: 'image/png', generated: true };
      }
      if (p.verified) p.verifiedAt = plusMin(p.at, 300);
      payments.push(p);
    }
  }

  // expenses
  const expenses: Expense[] = E.map((e, i) => {
    const trip = e.trip ? trips.find((t) => t.id === `t${e.trip}`)! : null;
    const submitted = trip ? plusMin(trip.startedAt ?? trip.createdAt, e.after ?? 60) : at(e.day ?? -1, '17:20');
    const code = `EX-${5100 + i + 1}`;
    const driverVeh = drivers.find((d) => d.id === e.d)?.vehicleId ?? null;
    const exp: Expense = {
      id: `e${i + 1}`,
      code,
      driverId: e.d,
      vehicleId: trip ? trip.vehicleId : driverVeh,
      tripId: trip ? trip.id : null,
      category: e.cat,
      amount: e.amt,
      date: submitted.slice(0, 10),
      description: e.desc,
      status: e.st,
      thread: (e.thread ?? []).map(([by, text]) => ({ by, text, at: plusMin(submitted, 240) })),
      submittedAt: submitted,
    };
    exp.date = isoDate(new Date(submitted));
    if (e.proof !== false) exp.proof = { name: `${e.cat.toLowerCase().replace(/ /g, '-')}-bill-${code}.jpg`, type: 'image/jpeg', generated: true };
    if (e.st === 'approved') {
      exp.approvedAmount = e.approved ?? e.amt;
      exp.reviewedAt = plusMin(submitted, 300);
    }
    if (e.st === 'rejected') {
      exp.rejectReason = e.reason;
      exp.reviewedAt = plusMin(submitted, 300);
    }
    if (e.st === 'clarification') exp.reviewedAt = plusMin(submitted, 240);
    return exp;
  });

  // settled cycles → deposit + settlement record, computed from the records above
  const deposits: Deposit[] = [];
  const settlements: Settlement[] = [];
  SETTLED_CYCLES.forEach(([driverId, nums, mode], i) => {
    const cycleTrips = nums.map((n) => trips.find((t) => t.id === `t${n}`)!);
    const ids = cycleTrips.map((t) => t.id);
    const collections = payments.filter((p) => ids.includes(p.tripId)).reduce((s, p) => s + p.amount, 0);
    const approved = expenses
      .filter((e) => e.tripId && ids.includes(e.tripId) && e.status === 'approved')
      .reduce((s, e) => s + (e.approvedAmount ?? e.amount), 0);
    const net = collections - approved;
    const last = cycleTrips[cycleTrips.length - 1];
    const closedAt = plusMin(last.completedAt!, 60 * 20);
    const depId = `dp${i + 1}`;
    deposits.push({
      id: depId,
      code: `DP-${3100 + i + 1}`,
      driverId,
      kind: net >= 0 ? 'deposit' : 'payout',
      amount: Math.abs(net),
      mode,
      ref: mode === 'UPI' ? utr(900 + i) : `Cash receipt #${4410 + i}`,
      at: plusMin(closedAt, -90),
      status: 'confirmed',
      confirmedAt: plusMin(closedAt, -30),
      note: `Settlement for ${cycleTrips.map((t) => t.code).join(', ')}`,
    });
    const stId = `st${i + 1}`;
    settlements.push({
      id: stId,
      code: `ST-${2100 + i + 1}`,
      driverId,
      from: cycleTrips[0].date,
      to: last.date,
      tripIds: ids,
      collections,
      approvedExpenses: approved,
      deposits: net >= 0 ? net : 0,
      payouts: net < 0 ? -net : 0,
      closingBalance: 0,
      closedAt,
      note: 'Cash and UPI reconciled with office',
    });
    for (const t of cycleTrips) {
      t.settledAt = closedAt;
      t.settlementId = stId;
    }
  });

  // current cycle deposits
  deposits.push(
    { id: 'dp20', code: 'DP-3120', driverId: 'd9', kind: 'deposit', amount: 3000, mode: 'UPI', ref: utr(4242), at: at(-1, '19:10'), status: 'confirmed', confirmedAt: at(-1, '19:45'), note: 'Part deposit after Chittorgarh trip' },
    { id: 'dp21', code: 'DP-3121', driverId: 'd4', kind: 'deposit', amount: 3000, mode: 'Cash', ref: 'Handed to Mr. Agarwal at office', at: ago(140).toISOString(), status: 'submitted', note: 'Salasar trip cash' },
    { id: 'dp22', code: 'DP-3122', driverId: 'd11', kind: 'deposit', amount: 1120, mode: 'UPI', ref: utr(5150), at: ago(48).toISOString(), status: 'submitted', note: 'Airport night transfer' },
  );

  // notifications
  const n = (to: string, kind: AppNotification['kind'], title: string, body: string, minAgo: number, read = false, link?: string): AppNotification => ({
    id: `n${Math.random().toString(36).slice(2, 9)}`,
    to,
    kind,
    title,
    body,
    at: ago(minAgo).toISOString(),
    read,
    link,
  });
  const notifications: AppNotification[] = [
    n('admin', 'deposit', 'Deposit submitted · ₹1,120', 'Arjun Bairwa submitted a UPI deposit for confirmation.', 48, false, '/admin/settlements?driver=d11'),
    n('admin', 'trip', 'Trip started · TR-1220', 'Sanjay Verma started Hawa Mahal → Pushkar (Fatima Sheikh).', 75, false, '/admin/trips?trip=t20'),
    n('admin', 'deposit', 'Deposit submitted · ₹3,000', 'Vikram Choudhary handed over cash for TR-1214.', 140, false, '/admin/settlements?driver=d4'),
    n('admin', 'expense', 'New expense · Fuel ₹2,500', 'Ramesh Kumar Saini · TR-1218 · Diesel 26.5 L – Shahpura.', 120, false, '/admin/expenses?status=pending'),
    n('admin', 'trip', 'Trip started · TR-1218', 'Ramesh Kumar Saini started Jaipur → Delhi IGI Airport T3.', 215, true, '/admin/trips?trip=t18'),
    n('admin', 'trip', 'Trip completed · TR-1217', 'Harish Jangid completed C-Scheme → Jaipur Airport. ₹950 cash collected.', 300, true, '/admin/trips?trip=t17'),
    n('admin', 'fleet', 'Insurance renewal due in 12 days', 'RJ14 TB 7783 (Dzire) insurance policy expires soon.', 600, false, '/admin/fleet?vehicle=v2'),
    n('admin', 'fleet', 'PUC certificate expired', 'RJ14 TF 9025 (Urbania) PUC expired 3 days ago.', 1500, true, '/admin/fleet?vehicle=v6'),
    n('d1', 'trip', 'New trip assigned · TR-1218', 'Jaipur City → Delhi IGI Airport T3 · Rahul Desai · 3 pax.', 1600, true, '/driver/trip?id=t18'),
    n('d1', 'expense', 'Expense approved · ₹3,100', 'Fuel for TR-1211 approved by office.', 2600, true),
    n('d4', 'expense', 'Clarification requested · ₹2,300', 'Office has a question about your fuel bill for TR-1214.', 2800, false, '/driver/expenses'),
    n('d6', 'expense', 'Expense rejected · ₹380', 'Meals for TR-1215: No bill attached. Please resubmit with the receipt.', 1200, false, '/driver/expenses'),
    n('d9', 'deposit', 'Deposit confirmed · ₹3,000', 'Your UPI deposit was confirmed by the office.', 900, true, '/driver/settlement'),
    n('d9', 'trip', 'New trip assigned · TR-1222', 'Malviya Nagar → Jaipur Airport · Priya Agarwal.', 400, false, '/driver/trip?id=t22'),
    n('d7', 'trip', 'New trip assigned · TR-1223', 'Jaipur → Udaipur · Sunrise Wedding Planners · 34 pax.', 700, false, '/driver/trip?id=t23'),
  ];

  // audit trail
  const audit: AuditEntry[] = [];
  let aN = 0;
  const log = (iso: string, actor: string, action: string, entity: string, detail?: string) =>
    audit.push({ id: `a${++aN}`, at: iso, actor, action, entity, detail });
  const dName = (id: string) => drivers.find((d) => d.id === id)!.name;
  for (const t of trips) {
    log(t.createdAt, 'Office (Admin)', 'Created trip', `trip:${t.id}`, `${t.code} assigned to ${dName(t.driverId)}`);
    if (t.startedAt) log(t.startedAt, dName(t.driverId), 'Started trip', `trip:${t.id}`, `Odometer ${t.odoStart}`);
    if (t.completedAt) log(t.completedAt, dName(t.driverId), 'Completed trip', `trip:${t.id}`, `Odometer ${t.odoEnd}`);
    if (t.cancelledAt) log(t.cancelledAt, 'Office (Admin)', 'Cancelled trip', `trip:${t.id}`, t.cancelReason);
    if (t.settledAt) log(t.settledAt, 'Office (Admin)', 'Settled trip', `trip:${t.id}`);
  }
  for (const p of payments) {
    log(p.at, dName(p.driverId), `Recorded ${p.mode} payment`, `trip:${p.tripId}`, `₹${p.amount}${p.upiRef ? ' · UTR ' + p.upiRef : ''}`);
    if (p.verifiedAt) log(p.verifiedAt, 'Office (Admin)', 'Verified payment', `trip:${p.tripId}`, `₹${p.amount}`);
  }
  for (const e of expenses) {
    log(e.submittedAt, dName(e.driverId), 'Submitted expense', `expense:${e.id}`, `${e.code} · ${e.category} ₹${e.amount}`);
    if (e.reviewedAt) log(e.reviewedAt, 'Office (Admin)', e.status === 'approved' ? 'Approved expense' : e.status === 'rejected' ? 'Rejected expense' : 'Requested clarification', `expense:${e.id}`, e.code);
  }
  for (const d of deposits) {
    log(d.at, dName(d.driverId), 'Submitted deposit', `deposit:${d.id}`, `${d.code} · ${d.mode} ₹${d.amount}`);
    if (d.confirmedAt) log(d.confirmedAt, 'Office (Admin)', 'Confirmed deposit', `deposit:${d.id}`, d.code);
  }
  audit.sort((a, b) => b.at.localeCompare(a.at));

  return {
    version: DB_VERSION,
    seededAt: now.toISOString(),
    vehicles,
    drivers,
    customers,
    trips,
    payments,
    expenses,
    deposits,
    settlements,
    notifications,
    audit,
    settings: {
      companyName: 'Rajpath Tours & Cabs',
      legalName: 'Rajpath Tours & Cabs Pvt. Ltd.',
      gstin: '08AAKCR4417F1Z2',
      address: '14, Station Road, Sindhi Camp, Jaipur, Rajasthan 302006',
      phone: '+91 141 236 7788',
      email: 'operations@rajpath-demo.in',
      baseCity: 'Jaipur',
      settlementCycle: 'Weekly',
      receiptRequiredAbove: 200,
      docReminderDays: 30,
      notifyAdmin: { expenses: true, deposits: true, trips: true },
      notifyDriver: { trips: true, expenses: true, deposits: true },
      gpsRefreshSec: 30,
    },
    counters: { trip: 1225, expense: 5100 + E.length, deposit: 3122, settlement: 2100 + SETTLED_CYCLES.length, customer: 20, payment: payN, vehicle: 10, driver: 12, maint: 50 },
  };
}
