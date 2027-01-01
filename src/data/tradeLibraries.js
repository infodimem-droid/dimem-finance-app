// Starting price lists for the Electrical and Air-con & Refrigeration worksheets (ZAR, Cape Town market, indicative).
// Row format: [unit, description, min, max]  -> price = mid-point of the range (flag n = indicative).
//             [unit, description]             -> no price known: "quote required" (flag q), price 0.
// Every price is editable in the Price list tab. They are budget allowances, NOT supplier quotations.
const mid = (a, b) => { const v = (a + (b ?? a)) / 2; return Math.round(v < 100 ? v * 100 : v) / (v < 100 ? 100 : 1); };
const sec = (key, en, rows) => ({
  key, name_en: en, name_fr: en,
  items: rows.map(([u, d, a, b]) => (a == null ? [1, u, d, d, 0, "nq"] : [1, u, d, d, mid(a, b), "n"])),
});
const Q = (u, names) => names.map(d => [u, d]);

export const EL_LIB = [
  sec("el_cables", "Cables and wiring (per metre)", [
    ["m", "GP wire 1.5 mm²", 5, 9], ["m", "GP wire 2.5 mm²", 8, 12], ["m", "GP wire 4 mm²", 15, 20],
    ["m", "Twin & Earth 1.5 mm²", 14.5, 17.57], ["m", "Twin & Earth 2.5 mm²", 22, 27.88], ["m", "Twin & Earth 4 mm²", 42, 45.26],
    ["m", "Twin & Earth 6 mm²", 52, 76.86], ["m", "Twin & Earth 10 mm²", 88, 113.52], ["m", "Twin & Earth 16 mm²", 140, 180],
    ["m", "2-core flexible cable", 15, 35], ["m", "3-core flexible cable", 20, 50],
    ["m", "4-core industrial cable", 40, 100], ["m", "5-core industrial cable", 55, 140],
    ...Q("m", ["Single-core copper cable", "Armoured cable (SWA) – size to be specified", "Welding cable", "Earth cable", "Control cable", "Instrumentation cable", "Screened cable", "Flexible motor cable",
      "Cable 25 mm²", "Cable 35 mm²", "Cable 50 mm²", "Cable 70 mm²", "Cable 95 mm²", "Cable 120 mm²", "Cable 150 mm²", "Cable 185 mm²"]),
    ...Q("pcs", ["Cable glands", "Cable lugs"]), ...Q("m", ["Cable tray", "Trunking", "Conduit"]),
  ]),
  sec("el_switches", "Switches, plugs and domestic accessories", [
    ["pcs", "Single light switch", 35, 60], ["pcs", "Double light switch", 45, 75], ["pcs", "Two-way switch", 45, 85],
    ["pcs", "Three-lever switch", 65, 100], ["pcs", "Four-lever switch", 75, 120],
    ["pcs", "Single 16A socket", 45, 100], ["pcs", "Double 16A socket", 80, 160],
    ["pcs", "Industrial socket 16A", 100, 250], ["pcs", "Industrial socket 32A", 180, 450],
    ["pcs", "3-pin plug top", 20, 65], ["pcs", "Junction box", 15, 100], ["pcs", "Ceiling rose", 20, 60], ["pcs", "Lamp holder", 15, 60],
    ["pcs", "Isolator switch", 90, 300], ["pcs", "Weatherproof socket", 100, 300],
  ]),
  sec("el_db", "Distribution boards and circuit protection", [
    ["pcs", "4-way DB enclosure", 100, 200], ["pcs", "8-way DB enclosure", 130, 300], ["pcs", "12-way DB enclosure", 150, 420],
    ["pcs", "18-way DB enclosure", 250, 500], ["pcs", "24-way DB enclosure", 400, 900], ["pcs", "Weatherproof DB", 300, 1200],
    ["pcs", "Single-pole breaker 10A", 35, 90], ["pcs", "Single-pole breaker 16A", 35, 90], ["pcs", "Single-pole breaker 20A", 35, 100], ["pcs", "Single-pole breaker 32A", 40, 120],
    ["pcs", "Double-pole breaker", 75, 200], ["pcs", "Three-pole breaker", 120, 450],
    ["pcs", "RCCB / earth leakage", 180, 650], ["pcs", "RCBO", 150, 500], ["pcs", "Surge protection device", 250, 1200],
    ["pcs", "Main switch", 100, 500], ["m", "DIN rail", 25, 100],
  ]),
  sec("el_motorctl", "Industrial motor-control components", [
    ["pcs", "Contactor 9A", 180, 450], ["pcs", "Contactor 18A", 250, 650], ["pcs", "Contactor 25A", 350, 850], ["pcs", "Contactor 40A", 500, 1200],
    ["pcs", "Thermal overload relay", 180, 650], ["pcs", "Motor protection breaker", 250, 1000], ["pcs", "Phase failure relay", 300, 800],
    ["pcs", "Timer relay", 150, 500], ["pcs", "Auxiliary contact block", 60, 200], ["pcs", "Push-button station", 100, 450],
    ["pcs", "Emergency stop button", 100, 300], ["pcs", "Selector switch", 80, 250], ["pcs", "Limit switch", 100, 450],
    ["pcs", "Proximity sensor", 150, 800], ["pcs", "Photoelectric sensor", 250, 1200],
    ["pcs", "VFD / inverter 0.75 kW", 1500, 4000], ["pcs", "VFD / inverter 2.2 kW", 2500, 6000], ["pcs", "VFD / inverter 5.5 kW", 5000, 12000],
    ["pcs", "Control panel enclosure", 500, 5000], ["pcs", "Industrial terminal block", 10, 60],
  ]),
  sec("el_motors", "Electric motors (3-phase, 4-pole)", [
    ["pcs", "Motor 0.37 kW", 1600, 3500], ["pcs", "Motor 0.55 kW", 1800, 3800], ["pcs", "Motor 0.75 kW", 2400, 4500], ["pcs", "Motor 1.1 kW", 2600, 4500],
    ["pcs", "Motor 1.5 kW", 3300, 7900], ["pcs", "Motor 2.2 kW", 3800, 9000], ["pcs", "Motor 3 kW", 5000, 10500], ["pcs", "Motor 4 kW", 6200, 14500],
    ["pcs", "Motor 5.5 kW", 7500, 16500], ["pcs", "Motor 7.5 kW", 9700, 23600], ["pcs", "Motor 11 kW", 15000, 25000], ["pcs", "Motor 15 kW", 16000, 35000],
  ]),
  sec("el_labour", "Electrical labour and lighting (enter your own rates)", [
    ...Q("h", ["Electrician – labour", "Electrician's assistant – labour"]), ...Q("day", ["Electrician – day rate"]),
    ...Q("pcs", ["LED downlight", "LED batten / strip light", "Flood light", "Emergency light", "Certificate of Compliance (CoC)"]), ...Q("lot", ["Transport / travel"]),
  ]),
];

export const HVAC_LIB = [
  sec("ac_split", "Air conditioners – complete split / cassette / ducted units", [
    ["pcs", "Split unit 9,000 BTU (indoor + outdoor)", 5000, 10000], ["pcs", "Split unit 12,000 BTU (indoor + outdoor)", 5800, 12500],
    ["pcs", "Split unit 18,000 BTU (indoor + outdoor)", 9000, 16000], ["pcs", "Split unit 24,000 BTU (indoor + outdoor)", 11000, 22000],
    ["pcs", "Split unit 30,000 BTU (indoor + outdoor)", 14000, 22000], ["pcs", "Commercial unit 36,000 BTU", 20000, 35000],
    ["pcs", "Cassette unit 24,000 BTU", 22000, 30000], ["pcs", "Cassette unit 36,000 BTU", 30000, 40000], ["pcs", "Cassette unit 48,000 BTU", 38000, 50000],
    ["pcs", "Portable air conditioner", 5000, 9000], ["pcs", "Floor-standing unit", 15000, 40000],
    ["pcs", "Ducted air conditioning system", 25000, 100000], ["pcs", "Ceiling concealed unit", 20000, 60000],
    ...Q("pcs", ["Rooftop package unit"]),
  ]),
  sec("ac_install", "Air-con installation materials and accessories", [
    ...Q("m", ["Refrigeration copper piping", "Copper pipe insulation", "Condensate drainage pipe", "Pipe trunking", "Electrical supply cable", "Interconnecting cable"]),
    ...Q("pcs", ["Condensate drain fittings", "Indoor mounting plate", "Wall sleeve", "Electrical isolator", "Weatherproof isolator enclosure", "Drainage pump", "Air filter", "Replacement fan motor",
      "Indoor fan assembly", "Outdoor fan assembly", "Temperature sensor", "Remote control", "Controller / thermostat"]),
    ...Q("set", ["Outdoor mounting brackets", "Anti-vibration rubber mounts", "Condensate collection accessories"]), ...Q("pack", ["Cable clips and fasteners"]),
  ]),
  sec("ac_services", "Air-con services and labour", [
    ...Q("pcs", ["Supply only – complete indoor and outdoor unit", "Supply and install", "Installation only", "Replacement of existing unit (remove and install)", "Maintenance / service visit", "Commissioning and testing"]),
    ...Q("h", ["Technician – labour"]), ...Q("day", ["Technician – day rate"]), ...Q("lot", ["Transport / travel"]),
    ...Q("pcs", ["Tool allowance: vacuum pump, manifold gauges, recovery unit, leak tester (only when charged to the job)"]),
  ]),
  sec("rf_units", "Refrigeration – cold-room units and equipment", [
    ["pcs", "Monobloc Eco cold-room unit, 0.652 HP", 46999], ["pcs", "Monobloc Max cold-room unit, 1.5 HP", 59999, 64999], ["pcs", "Monobloc Max cold-room unit, 2.5 HP", 79999],
    ["pcs", "HC Glacio split refrigeration unit, 2.2 kW", 69999], ["pcs", "HC Glacio freezer-room unit, 1.4 kW", 73999],
    ...Q("pcs", ["Small condensing unit", "Medium condensing unit", "Industrial condensing unit", "Hermetic compressor", "Semi-hermetic compressor", "Scroll compressor", "Evaporator", "Air-cooled condenser",
      "Condenser fan motor", "Evaporator fan motor", "Defrost heater", "Temperature controller", "Digital thermostat", "Solenoid valve", "Expansion valve", "Filter drier", "Sight glass",
      "Pressure control switch", "Refrigeration receiver", "Oil separator", "Suction accumulator"]),
  ]),
  sec("rf_panels", "Cold-room panels, doors and accessories", [
    ...Q("m2", ["PU insulated panel 50 mm", "PU insulated panel 75 mm", "PU insulated panel 80 mm", "PU insulated panel 100 mm", "PU insulated panel 120 mm", "PU insulated panel 150 mm", "PU insulated panel 200 mm",
      "Insulated floor panel", "Insulated ceiling panel"]),
    ...Q("pcs", ["Cold-room sliding door", "Cold-room hinged door", "Freezer-room door", "Door frame", "Cam-lock panel accessories"]), ...Q("set", ["Door heater accessories", "Floor insulation accessories"]),
    ...Q("m", ["Panel corner flashing", "Aluminium joining profile", "PVC internal corner profile"]), ...Q("pcs", ["Sealant / jointing cartridge"]), ...Q("pack", ["Panel fasteners"]),
  ]),
  sec("rf_pipe", "Refrigeration pipework and controls", [
    ...Q("m", ["Refrigeration-grade copper tubing", "Refrigeration pipe insulation"]),
    ...Q("pcs", ["Copper elbows, tees and reducers", "Pipe supports and brackets", "Refrigeration service valve", "Pressure switch", "Temperature sensor", "Refrigeration controller",
      "Condensate drainage accessory", "Defrost control accessory", "Refrigeration electrical control panel", "Refrigerant gas (by type, registered handler only)"]),
  ]),
];
