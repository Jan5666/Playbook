import { TV_SLUG } from './logo-tv-ids.mjs';
import { FUND_ART } from './logo-fund-ids.mjs';
import { unpackKeys } from './logo-pack.mjs';

// MARKET:TICKER -> the art id of the house that runs the fund (see logo-funds.mjs).
export const FUND_SLUG = {};
for (const [art, packed] of Object.entries(FUND_ART)) for (const k of unpackKeys(packed)) FUND_SLUG[k] = art;

// Per-market logo resolution. The ONE rule this file exists to enforce:
// outside the US market, a bare ticker is never a lookup key. Bare-ticker
// endpoints are US-centric and return the US listing with a 200 — MTN resolves
// to Vail Resorts, SOL to ReneSola. See the spec, §1 Claim A.
//
// The safe key outside the US is the company's own DOMAIN. A domain is
// self-evidently checkable by a human reading this file (a ticker→ISIN row is
// not), and a domain-keyed icon service can only ever answer with art from that
// company's own site. That is why DOMAIN_BY_KEY carries the non-US universe and
// ISIN_BY_TICKER is now only a fallback for the handful it was already pinned on.

export const ISIN_BY_TICKER = {
  'JSE:NPN': 'ZAE000015889', 'JSE:SOL': 'ZAE000006896', 'JSE:MTN': 'ZAE000042164',
  'JSE:SHP': 'ZAE000012084', 'JSE:PRX': 'NL0013654783', 'JSE:FSR': 'ZAE000066304',
  'JSE:CPI': 'ZAE000035861', 'JSE:BVT': 'ZAE000117321', 'JSE:KIO': 'ZAE000085346',
  'JSE:DSY': 'ZAE000022331', 'JSE:AGL': 'GB00B1XZS820', 'JSE:BTI': 'GB0002875804',
  'JSE:CFR': 'CH0210483332', 'JSE:ABG': 'ZAE000255915', 'JSE:SBK': 'ZAE000109815',
};

// MARKET:TICKER -> the company's primary web domain. Every entry here is the
// operating company's own site, so the art that comes back is its own mark.
// Dual listings (BHP on JSE and ASX, Glencore on JSE and LSE) deliberately
// repeat the same domain — one company, one mark.
export const DOMAIN_BY_KEY = {
  // ─── JSE operating companies ──────────────────────────────────────────────
  'JSE:ABG': 'absa.africa', 'JSE:ADH': 'advtech.co.za', 'JSE:AEL': 'altron.com',
  'JSE:AFE': 'aeciworld.com', 'JSE:AFH': 'alexforbes.com', 'JSE:AGL': 'angloamerican.com',
  'JSE:ANG': 'anglogoldashanti.com', 'JSE:APH': 'alphaminresources.com',
  'JSE:APN': 'aspenpharma.com', 'JSE:ARI': 'arm.co.za', 'JSE:ARL': 'astralfoods.com',
  'JSE:AVI': 'avi.co.za', 'JSE:BAT': 'brait.com', 'JSE:BHG': 'bhp.com',
  'JSE:BID': 'bidcorpgroup.com', 'JSE:BLU': 'bluelabeltelecoms.co.za', 'JSE:BTI': 'bat.com',
  'JSE:BVT': 'bidvest.com', 'JSE:BYI': 'bytesplc.com', 'JSE:CFR': 'richemont.com',
  'JSE:CGR': 'calgrom3.com', 'JSE:CLS': 'clicksgroup.co.za', 'JSE:CMH': 'cmh.co.za',
  'JSE:CML': 'coronation.com', 'JSE:CPI': 'capitecbank.co.za', 'JSE:DCP': 'dischem.co.za',
  'JSE:DRD': 'drdgold.com', 'JSE:DSY': 'discovery.co.za', 'JSE:DTC': 'datatec.com',
  'JSE:EQU': 'equites.co.za', 'JSE:EXX': 'exxaro.com', 'JSE:FBR': 'famousbrands.co.za',
  'JSE:FFB': 'fortressfund.co.za', 'JSE:FSR': 'firstrand.co.za', 'JSE:GFI': 'goldfields.com',
  'JSE:GLN': 'glencore.com', 'JSE:GND': 'grindrod.com', 'JSE:GRT': 'growthpoint.co.za',
  'JSE:HAR': 'harmony.co.za', 'JSE:HCI': 'hci.co.za', 'JSE:HDC': 'hudaco.co.za',
  'JSE:HMN': 'hammerson.com', 'JSE:HYP': 'hyprop.co.za', 'JSE:IMP': 'implats.co.za',
  'JSE:INL': 'investec.com', 'JSE:INP': 'investec.com', 'JSE:ITE': 'italtile.co.za',
  'JSE:JSE': 'jse.co.za', 'JSE:KAP': 'kap.co.za', 'JSE:KIO': 'angloamericankumba.com',
  'JSE:KRO': 'karooooo.com', 'JSE:KST': 'psg.co.za', 'JSE:LBR': 'libstar.co.za',
  'JSE:LHC': 'lifehealthcare.co.za', 'JSE:LTE': 'lighthouse.mu', 'JSE:MNP': 'mondigroup.com',
  'JSE:MRP': 'mrpricegroup.com', 'JSE:MSP': 'masrei.com', 'JSE:MTA': 'metair.co.za',
  'JSE:MTH': 'motus.co.za', 'JSE:MTM': 'momentum.co.za', 'JSE:MTN': 'mtn.com',
  'JSE:NED': 'nedbank.co.za', 'JSE:NPH': 'northam.co.za', 'JSE:NPK': 'nampak.com',
  'JSE:NPN': 'naspers.com', 'JSE:NRP': 'nepirockcastle.com', 'JSE:NTC': 'netcare.co.za',
  'JSE:OCE': 'oceana.co.za', 'JSE:OMN': 'omnia.co.za', 'JSE:OMU': 'oldmutual.com',
  'JSE:OUT': 'outsurance.co.za', 'JSE:PAN': 'panafricanresources.com', 'JSE:PIK': 'pnp.co.za',
  'JSE:PPC': 'ppc.africa', 'JSE:PPH': 'pepkor.co.za', 'JSE:PRX': 'prosus.com',
  'JSE:QLT': 'quilter.com', 'JSE:RBX': 'raubex.com', 'JSE:RCL': 'rclfoods.com',
  'JSE:RDF': 'redefine.co.za', 'JSE:REM': 'remgro.com', 'JSE:RES': 'resilient.co.za',
  'JSE:RLO': 'reunert.com', 'JSE:RNI': 'reinet.com', 'JSE:SAC': 'sacorporatefund.co.za',
  'JSE:SAP': 'sappi.com', 'JSE:SBK': 'standardbank.com', 'JSE:SEA': 'spearprop.co.za',
  'JSE:SHC': 'shaftesburycapital.com', 'JSE:SHG': 'seaharvest.co.za', 'JSE:SHP': 'shoprite.co.za',
  'JSE:SLM': 'sanlam.com', 'JSE:SNT': 'santam.co.za', 'JSE:SOH': 'southoceanholdings.com',
  'JSE:SOL': 'sasol.com', 'JSE:SPP': 'spar.co.za', 'JSE:SSU': 'southernsun.com',
  'JSE:SSW': 'sibanyestillwater.com', 'JSE:SUI': 'suninternational.com',
  'JSE:SUR': 'spurcorporation.com', 'JSE:SYG': 'sygnia.co.za', 'JSE:TBS': 'tigerbrands.com',
  'JSE:TFG': 'tfglimited.co.za', 'JSE:TGA': 'thungela.com', 'JSE:THA': 'tharisa.com',
  'JSE:TKG': 'telkom.co.za', 'JSE:TRU': 'truworths.co.za', 'JSE:VAL': 'valterraplatinum.com',
  'JSE:VKE': 'vukile.co.za', 'JSE:VOD': 'vodacom.co.za', 'JSE:WBO': 'wbho.co.za',
  'JSE:WHL': 'woolworthsholdings.co.za', 'JSE:YRK': 'york.co.za', 'JSE:ZED': 'zeder.co.za',
  // JSE, remainder of the sector map: alternate codes, preference shares and
  // mid caps. A preference share carries its issuer's mark (ABSP is Absa).
  'JSE:ABSP': 'absa.africa', 'JSE:ADV': 'advtech.co.za', 'JSE:AEG': 'aveng.co.za',
  'JSE:AIL': 'arcinvestments.co.za', 'JSE:AIP': 'adcock.com', 'JSE:ALT': 'altron.com',
  'JSE:AMS': 'valterraplatinum.com', 'JSE:APF': 'acceleratepf.co.za', 'JSE:ARM': 'arm.co.za',
  'JSE:ART': 'argent.co.za', 'JSE:ATT': 'attacq.co.za', 'JSE:BAW': 'barloworld.com',
  'JSE:BGA': 'absa.africa', 'JSE:BHP': 'bhp.com', 'JSE:BWN': 'balwin.co.za',
  'JSE:CPIP': 'capitecbank.co.za', 'JSE:CSB': 'cashbuild.co.za', 'JSE:EMI': 'emira.co.za',
  'JSE:ENX': 'enxgroup.co.za', 'JSE:EOH': 'eoh.co.za', 'JSE:FFA': 'fortressfund.co.za',
  'JSE:GML': 'gemfieldsgroup.com', 'JSE:GPI': 'grandparade.co.za', 'JSE:IVT': 'invictaholdings.co.za',
  'JSE:LEW': 'lewisgroup.co.za', 'JSE:MCG': 'multichoice.com', 'JSE:MND': 'mondigroup.com',
  'JSE:MUR': 'murrob.com', 'JSE:N91': 'ninetyone.com', 'JSE:NHM': 'northam.co.za',
  'JSE:NIN': 'ninetyone.com', 'JSE:OCT': 'octodec.co.za', 'JSE:ORN': 'orionminerals.com.au',
  'JSE:PPE': 'purplegroup.co.za', 'JSE:PSG': 'psggroup.co.za', 'JSE:RBP': 'bafokengplatinum.co.za',
  'JSE:RFG': 'rfg.co.za', 'JSE:RMB': 'rmbh.co.za', 'JSE:RMH': 'rmbh.co.za',
  'JSE:RMI': 'outsurance.co.za', 'JSE:S32': 'south32.net', 'JSE:SEP': 'sephakuholdings.com',
  'JSE:SPG': 'supergroup.co.za', 'JSE:SSS': 'storage.co.za', 'JSE:TCP': 'transactioncapital.co.za',
  'JSE:TEX': 'textonproperty.co.za', 'JSE:TSG': 'tsogosun.com',
  // ─── LSE ──────────────────────────────────────────────────────────────────
  'LSE:HSBA': 'hsbc.com', 'LSE:BP': 'bp.com', 'LSE:SHEL': 'shell.com',
  'LSE:AZN': 'astrazeneca.com', 'LSE:GSK': 'gsk.com', 'LSE:ULVR': 'unilever.com',
  'LSE:RIO': 'riotinto.com', 'LSE:AAL': 'angloamerican.com', 'LSE:GLEN': 'glencore.com',
  'LSE:VOD': 'vodafone.com', 'LSE:BT-A': 'bt.com', 'LSE:LLOY': 'lloydsbank.com',
  'LSE:BARC': 'barclays.co.uk', 'LSE:NWG': 'natwestgroup.com', 'LSE:STAN': 'sc.com',
  'LSE:DGE': 'diageo.com', 'LSE:REL': 'relx.com', 'LSE:CPG': 'compass-group.com',
  'LSE:WPP': 'wpp.com', 'LSE:EXPN': 'experianplc.com', 'LSE:LSE': 'lseg.com',
  'LSE:NG': 'nationalgrid.com', 'LSE:SSE': 'sse.com', 'LSE:BKG': 'berkeleygroup.co.uk',
  'LSE:ABDN': 'abrdn.com', 'LSE:ABF': 'abf.co.uk', 'LSE:ADM': 'admiralgroup.co.uk',
  'LSE:AHT': 'ashtead-group.com', 'LSE:AJB': 'ajbell.co.uk', 'LSE:ANTO': 'antofagasta.co.uk',
  'LSE:AV': 'aviva.com', 'LSE:BA': 'baesystems.com', 'LSE:BAB': 'babcockinternational.com',
  'LSE:BATS': 'bat.com', 'LSE:BBOX': 'tritaxbigbox.co.uk', 'LSE:BDEV': 'barrattredrow.co.uk',
  'LSE:BGEO': 'bankofgeorgiagroup.com', 'LSE:BLND': 'britishland.com', 'LSE:BME': 'bmstores.co.uk',
  'LSE:BNZL': 'bunzl.com', 'LSE:CBG': 'closebrothers.com', 'LSE:CCH': 'coca-colahellenic.com',
  'LSE:CNA': 'centrica.com', 'LSE:CRDA': 'croda.com', 'LSE:CRH': 'crh.com',
  'LSE:CTEC': 'convatecgroup.com', 'LSE:DCC': 'dcc.ie', 'LSE:DRX': 'drax.com',
  'LSE:ENQ': 'enquest.com', 'LSE:ENT': 'entaingroup.com', 'LSE:FLTR': 'flutter.com',
  'LSE:FRAS': 'frasers.group', 'LSE:FRES': 'fresnilloplc.com', 'LSE:FXPO': 'ferrexpo.com',
  'LSE:GAW': 'games-workshop.com', 'LSE:GNS': 'genusplc.com', 'LSE:GRI': 'graingerplc.co.uk',
  'LSE:HBR': 'harbourenergy.com', 'LSE:HIK': 'hikma.com', 'LSE:HLMA': 'halma.com',
  'LSE:HLN': 'haleon.com', 'LSE:HOC': 'hochschildmining.com', 'LSE:HSX': 'hiscoxgroup.com',
  'LSE:HWDN': 'howdenjoinerygroupplc.com', 'LSE:IAG': 'iairgroup.com', 'LSE:ICG': 'icgam.com',
  'LSE:IGG': 'iggroup.com', 'LSE:III': '3i.com', 'LSE:IMB': 'imperialbrandsplc.com',
  'LSE:IMI': 'imiplc.com', 'LSE:INVP': 'investec.com', 'LSE:ITV': 'itvplc.com',
  'LSE:JD': 'jdplc.com', 'LSE:KNOS': 'kainos.com', 'LSE:LAND': 'landsec.com',
  'LSE:LGEN': 'legalandgeneralgroup.com', 'LSE:LSEG': 'lseg.com', 'LSE:MNDI': 'mondigroup.com',
  'LSE:MNG': 'mandg.com', 'LSE:MRO': 'melroseplc.net', 'LSE:NXT': 'nextplc.co.uk',
  'LSE:OCDO': 'ocadogroup.com', 'LSE:OSB': 'osb.co.uk', 'LSE:PAGE': 'page.com',
  'LSE:PETS': 'petsathome.com', 'LSE:PHNX': 'thephoenixgroup.com', 'LSE:PHP': 'phpgroup.co.uk',
  'LSE:PNN': 'pennon-group.co.uk', 'LSE:PRU': 'prudentialplc.com', 'LSE:PSN': 'persimmonhomes.com',
  'LSE:PSON': 'pearson.com', 'LSE:QQ': 'qinetiq.com', 'LSE:RKT': 'reckitt.com',
  'LSE:ROR': 'rotork.com', 'LSE:RR': 'rolls-royce.com', 'LSE:RTO': 'rentokil-initial.com',
  'LSE:SBRY': 'sainsburys.co.uk', 'LSE:SDR': 'schroders.com', 'LSE:SDRC': 'schroders.com',
  'LSE:SGE': 'sage.com', 'LSE:SGRO': 'segro.com', 'LSE:SMIN': 'smiths.com',
  'LSE:SN': 'smith-nephew.com', 'LSE:SPX': 'spiraxgroup.com', 'LSE:STJ': 'sjp.co.uk',
  'LSE:SVT': 'severntrent.com', 'LSE:SXS': 'spectris.com', 'LSE:TLW': 'tullowoil.com',
  'LSE:TSCO': 'tescoplc.com', 'LSE:TUI': 'tuigroup.com', 'LSE:TW': 'taylorwimpey.co.uk',
  'LSE:UTG': 'unite-group.co.uk', 'LSE:UU': 'unitedutilities.com', 'LSE:WEIR': 'global.weir',
  'LSE:WIZ': 'wizzair.com', 'LSE:WTB': 'whitbread.co.uk',
  // ─── ASX ──────────────────────────────────────────────────────────────────
  'ASX:CBA': 'commbank.com.au', 'ASX:BHP': 'bhp.com', 'ASX:CSL': 'csl.com',
  'ASX:ANZ': 'anz.com.au', 'ASX:WBC': 'westpac.com.au', 'ASX:NAB': 'nab.com.au',
  'ASX:WES': 'wesfarmers.com.au', 'ASX:WOW': 'woolworthsgroup.com.au',
  'ASX:MQG': 'macquarie.com', 'ASX:RIO': 'riotinto.com', 'ASX:FMG': 'fmgl.com.au',
  'ASX:TCL': 'transurban.com', 'ASX:GMG': 'goodman.com', 'ASX:REA': 'rea-group.com',
  'ASX:ALL': 'aristocrat.com', 'ASX:COL': 'colesgroup.com.au', 'ASX:TLS': 'telstra.com.au',
  'ASX:XRO': 'xero.com', 'ASX:APX': 'appen.com', 'ASX:APT': 'afterpay.com',
  'ASX:ZIP': 'zip.co', 'ASX:A2M': 'thea2milkcompany.com', 'ASX:ALU': 'altium.com',
  'ASX:AMC': 'amcor.com', 'ASX:APA': 'apagroup.com.au', 'ASX:ASX': 'asx.com.au',
  'ASX:AZJ': 'aurizon.com.au', 'ASX:BXB': 'brambles.com', 'ASX:CAR': 'carsales.com.au',
  'ASX:COH': 'cochlear.com', 'ASX:CPU': 'computershare.com', 'ASX:DMP': 'dominos.com.au',
  'ASX:EVN': 'evolutionmining.com.au', 'ASX:GPT': 'gpt.com.au', 'ASX:HVN': 'harveynormanholdings.com.au',
  'ASX:IAG': 'iag.com.au', 'ASX:IGO': 'igo.com.au', 'ASX:JBH': 'jbhifi.com.au',
  'ASX:JHX': 'jameshardie.com.au', 'ASX:LYC': 'lynasrareearths.com', 'ASX:MFG': 'magellangroup.com.au',
  'ASX:MGR': 'mirvac.com', 'ASX:MIN': 'mineralresources.com.au', 'ASX:NEM': 'newmont.com',
  'ASX:NST': 'nsrltd.com', 'ASX:ORG': 'originenergy.com.au', 'ASX:PLS': 'pilbaraminerals.com.au',
  'ASX:PME': 'promedicus.com', 'ASX:QAN': 'qantas.com', 'ASX:QBE': 'qbe.com',
  'ASX:RHC': 'ramsayhealth.com', 'ASX:RMD': 'resmed.com', 'ASX:S32': 'south32.net',
  'ASX:SCG': 'scentregroup.com', 'ASX:SEK': 'seek.com.au', 'ASX:SGP': 'stockland.com.au',
  'ASX:SHL': 'sonichealthcare.com', 'ASX:STO': 'santos.com', 'ASX:SUN': 'suncorpgroup.com.au',
  'ASX:TWE': 'tweglobal.com', 'ASX:WDS': 'woodside.com', 'ASX:WHC': 'whitehavencoal.com.au',
  'ASX:WTC': 'wisetechglobal.com',
  // ─── Frankfurt (XETRA) ────────────────────────────────────────────────────
  'FRA:SAP': 'sap.com', 'FRA:SIE': 'siemens.com', 'FRA:ALV': 'allianz.com',
  'FRA:DTE': 'telekom.com', 'FRA:BMW': 'bmwgroup.com', 'FRA:VOW3': 'volkswagen-group.com',
  'FRA:MBG': 'mercedes-benz.com', 'FRA:DBK': 'db.com', 'FRA:BAS': 'basf.com',
  'FRA:BAYN': 'bayer.com', 'FRA:IFX': 'infineon.com', 'FRA:MUV2': 'munichre.com',
  'FRA:PAH3': 'porsche-se.com', 'FRA:P911': 'porsche.com', 'FRA:PORS': 'porsche.com',
  'FRA:CON': 'continental.com', 'FRA:HEN3': 'henkel.com', 'FRA:BEI': 'beiersdorf.com',
  'FRA:FRE': 'fresenius.com', 'FRA:RWE': 'rwe.com', 'FRA:EOAN': 'eon.com',
  'FRA:MTX': 'mtu.de', 'FRA:HEI': 'heidelbergmaterials.com', 'FRA:HOT': 'hochtief.com',
  'FRA:CBK': 'commerzbank.com', 'FRA:DB1': 'deutsche-boerse.com', 'FRA:HNR1': 'hannover-re.com',
  'FRA:ADS': 'adidas-group.com', 'FRA:PUM': 'puma.com', 'FRA:ZAL': 'zalando.com',
  'FRA:HFG': 'hellofreshgroup.com', 'FRA:LIN': 'linde.com', 'FRA:SY1': 'symrise.com',
  'FRA:COV': 'covestro.com', 'FRA:1COV': 'covestro.com', 'FRA:SHL': 'siemens-healthineers.com',
  'FRA:MRK': 'merckgroup.com', 'FRA:QIA': 'qiagen.com', 'FRA:VNA': 'vonovia.de',
  'FRA:LEG': 'leg-se.com', 'FRA:DPW': 'dhl.com', 'FRA:BNR': 'brenntag.com',
  'FRA:ENR': 'siemens-energy.com',
  // ─── Euronext Paris ───────────────────────────────────────────────────────
  'PAR:AIR': 'airbus.com', 'PAR:SU': 'se.com', 'PAR:SAF': 'safran-group.com',
  'PAR:VIE': 'veolia.com', 'PAR:TTE': 'totalenergies.com', 'PAR:SAN': 'sanofi.com',
  'PAR:BNP': 'bnpparibas.com', 'PAR:GLE': 'societegenerale.com', 'PAR:ACA': 'credit-agricole.com',
  'PAR:CS': 'axa.com', 'PAR:MC': 'lvmh.com', 'PAR:RMS': 'hermes.com',
  'PAR:KER': 'kering.com', 'PAR:EL': 'essilorluxottica.com', 'PAR:OR': 'loreal.com',
  'PAR:BN': 'danone.com', 'PAR:RI': 'pernod-ricard.com', 'PAR:AI': 'airliquide.com',
  'PAR:ORA': 'orange.com', 'PAR:PUB': 'publicisgroupe.com', 'PAR:VIV': 'vivendi.com',
  'PAR:ENGI': 'engie.com', 'PAR:CAP': 'capgemini.com', 'PAR:LR': 'legrand.com',
  'PAR:ALO': 'alstom.com', 'PAR:AMUN': 'amundi.com', 'PAR:HO': 'thalesgroup.com',
  'PAR:STLAP': 'stellantis.com', 'PAR:ERA': 'eramet.com', 'PAR:TFI': 'groupe-tf1.fr',
  'PAR:ATO': 'atos.net', 'PAR:DSY': '3ds.com', 'PAR:STMPA': 'st.com', 'PAR:STM': 'st.com',
  'PAR:URW': 'urw.com', 'PAR:GFC': 'gecina.fr', 'PAR:SGO': 'saint-gobain.com',
  'PAR:ML': 'michelin.com', 'PAR:DG': 'vinci.com', 'PAR:EN': 'bouygues.com',
  'PAR:TEP': 'teleperformance.com', 'PAR:CA': 'carrefour.com', 'PAR:BVI': 'bureauveritas.com',
  'PAR:EDEN': 'edenred.com', 'PAR:ERF': 'eurofins.com',
  // ─── Euronext Amsterdam ───────────────────────────────────────────────────
  'AMS:ASML': 'asml.com', 'AMS:ADYEN': 'adyen.com', 'AMS:PHIA': 'philips.com',
  'AMS:INGA': 'ing.com', 'AMS:ABN': 'abnamro.com', 'AMS:AGN': 'aegon.com',
  'AMS:NN': 'nn-group.com', 'AMS:HEIA': 'theheinekencompany.com', 'AMS:AD': 'aholddelhaize.com',
  'AMS:PRX': 'prosus.com', 'AMS:UMG': 'universalmusic.com', 'AMS:AKZA': 'akzonobel.com',
  'AMS:WKL': 'wolterskluwer.com', 'AMS:RAND': 'randstad.com', 'AMS:BESI': 'besi.com',
  'AMS:ASM': 'asm.com', 'AMS:ASRNL': 'asrnl.com', 'AMS:JDEP': 'jdepeets.com',
  'AMS:OCI': 'oci-global.com', 'AMS:AALB': 'aalberts.com', 'AMS:PNL': 'postnl.nl',
  'AMS:TKWY': 'justeattakeaway.com', 'AMS:UNA': 'unilever.com', 'AMS:MT': 'arcelormittal.com',
  'AMS:GLPG': 'glpg.com', 'AMS:IMCD': 'imcdgroup.com', 'AMS:KPN': 'kpn.com',
  'AMS:EXO': 'exor.com', 'AMS:REN': 'relx.com',
  // EU_SUGGESTIONS rows without an `exchange` fall back to FRA, so the handful
  // that names Amsterdam/Paris companies needs both keys.
  'FRA:ASML': 'asml.com', 'FRA:PHIA': 'philips.com', 'FRA:INGA': 'ing.com',
  'FRA:HEIA': 'theheinekencompany.com', 'FRA:AIR': 'airbus.com', 'FRA:TTE': 'totalenergies.com',
  'FRA:SAN': 'sanofi.com', 'FRA:BNP': 'bnpparibas.com', 'FRA:MC': 'lvmh.com',
  'FRA:OR': 'loreal.com', 'FRA:SU': 'se.com', 'FRA:AI': 'airliquide.com',
};

// SA ETFs carry the managing house's mark: an investor recognises "Satrix", not
// a per-fund logo that does not exist. Prefix order matters — the first match
// wins, so the longer, more specific prefixes come first.
export const ISSUER_BY_PREFIX = [
  { test: /^STX/, issuer: 'satrix' },
  { test: /^SY[GF]/, issuer: 'sygnia' },          // SYG*, and SYFANG (Itrix FANG.AI)
  { test: /^ETF/, issuer: '1nvest' },
  // NFETNC/NFETNQ are FNB's notes on Netflix, not NewFunds.
  { test: /^NF(?!ETN)|^NEWUSD$/, issuer: 'newfunds' },
  { test: /^NGPL|^GLD$/, issuer: 'newgold' },     // NewGold's own metal funds
  { test: /^COG|^COOPTI/, issuer: 'coronation' },
  { test: /^ASH/, issuer: 'ashburton' },
  { test: /^FNB/, issuer: 'fnb' },
  // CoreShares was absorbed by 10X, so its CS*/CTOP/DIVTRX range and 10X's own
  // funds are one house today and must not render as two different marks.
  { test: /^CS[PENT]|^CSGOVI|^CSYSB|^CTOP|^DIVTRX|^GLODIV|^GLPROP|^GLOBAL$|^INCOME$|^APACXJ|^WNXT40|^WTOP20/, issuer: 'tenx' },
  // EasyETFs also hosts co-branded actively managed funds whose codes carry no
  // EasyETFs prefix (Benguela, MitonOptimal, Squirrel Away, its own Best Ideas).
  { test: /^AAG|^AAS|^EASY|^CARTBL|^BEST$|^BGFMAI|^MITONC|^SQRL/, issuer: 'easyetfs' },
  { test: /^91/, issuer: 'ninetyone' },          // 91DINC, 91GEQ, 91SAEQ...
  { test: /^AFX/, issuer: 'alexforbes' },        // Alexander Forbes' Satrix-run AMETFs
  { test: /^RW(DVF|GPR|INC)/, issuer: 'reitway' },
  { test: /^PCWGE/, issuer: 'portfoliometrix' },
  { test: /^VUNGLE/, issuer: 'vunani' },
];

export const ISSUERS = {
  satrix: { name: 'Satrix', domain: 'satrix.co.za' },
  sygnia: { name: 'Sygnia', domain: 'sygnia.co.za' },
  '1nvest': { name: '1nvest', domain: '1nvest.co.za' },
  // Absa's range of share and bond funds. They used to show NewGold's word mark,
  // which reads as "gold" on a momentum fund.
  newfunds: { name: 'NewFunds', domain: 'newfunds.co.za', art: 'JSE:ABG' },
  newgold: { name: 'NewGold', domain: 'newfunds.co.za' },
  coronation: { name: 'Coronation', domain: 'coronation.com', art: 'JSE:CML' },
  ashburton: { name: 'Ashburton', domain: 'ashburtoninvestments.com' },
  fnb: { name: 'FNB', domain: 'fnb.co.za' },
  // Its funds arrived with four different tiles: 10X's hexagon, a cropped copy of
  // it, CoreShares' retired logo and 10x Genomics', a US biotech.
  tenx: { name: '10X', domain: '10x.co.za', art: 'JSE:APACXJ' },
  easyetfs: { name: 'EasyETFs', domain: 'easyequities.co.za' },
  reitway: { name: 'Reitway Global', domain: 'reitwayglobal.com' },
  portfoliometrix: { name: 'PortfolioMetrix', domain: 'portfoliometrix.com' },
  vunani: { name: 'Vunani', domain: 'vunanifm.co.za' },
  // `art` = the key whose shipped tile every fund of this house reuses. Used
  // where the house's mark comes from its listed PARENT's slug, so a favicon
  // fetched for the fund could only ever produce a second, different tile.
  ninetyone: { name: 'Ninety One', domain: 'ninetyone.com', art: 'JSE:N91' },
  alexforbes: { name: 'Alexander Forbes', domain: 'alexforbes.com', art: 'JSE:AFH' },
};

// The key whose art a JSE/TFSA fund must reuse, or null. Scoped like domainFor:
// the issuer prefixes describe SA-listed funds only.
export function issuerArtFor(market, ticker) {
  if (market !== 'JSE' && market !== 'TFSA') return null;
  const iss = issuerFor(ticker);
  return (iss && ISSUERS[iss] && ISSUERS[iss].art) || null;
}

export const CRYPTO_ID = {
  BTC: 'btc', ETH: 'eth', XRP: 'xrp', SOL: 'sol', ADA: 'ada', DOGE: 'doge',
  DOT: 'dot', LINK: 'link', LTC: 'ltc', AVAX: 'avax', MATIC: 'matic', UNI: 'uni',
  BCH: 'bch', XLM: 'xlm', ATOM: 'atom', XMR: 'xmr', ETC: 'etc', FIL: 'fil',
  NEAR: 'near', ALGO: 'algo', HBAR: 'hbar', AAVE: 'aave', MKR: 'mkr', TRX: 'trx',
  USDT: 'usdt', USDC: 'usdc', BNB: 'bnb', SHIB: 'shib', TON: 'ton', XTZ: 'xtz',
};

const CRYPTO_CDN = 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color';

export function issuerFor(ticker) {
  const hit = ISSUER_BY_PREFIX.find(p => p.test.test(ticker));
  return hit ? hit.issuer : null;
}

// The issuer prefixes describe SA-listed funds only. Applying them anywhere else
// would misread US tickers that happen to collide — GLD is NewGold on the JSE and
// SPDR Gold Shares in New York.
const FUND_MARKETS = new Set(['JSE', 'TFSA']);
export function domainFor(market, ticker) {
  const direct = DOMAIN_BY_KEY[`${market}:${ticker}`];
  if (direct) return direct;
  if (!FUND_MARKETS.has(market)) return null;
  const issuer = issuerFor(ticker);
  return issuer && ISSUERS[issuer] ? ISSUERS[issuer].domain : null;
}

// Keys whose available art is KNOWN WRONG. A denied key resolves to nothing, so
// the UI falls back to its monogram rather than showing another company's mark.
// Do not remove an entry here without new art verified by eye.
//
// JSE:KIO was denied here until 2026-07-28. The reason was that every source,
// including angloamericankumba.com's own icon, returned the parent Anglo
// American triangle, and the owner ruled it must be Kumba's own mark or
// nothing. The TradingView source added on 2026-07-28 carries a Kumba-specific
// mark (`kumba-iron-ore-ltd`), which is a different file from `anglo-american`
// — so the condition of that ruling is now met and the entry is lifted rather
// than overridden. It is called out on the contact sheet for confirmation.
export const DENY = new Set([
  // PortfolioMetrix: its slug is 10x Genomics' (see TV_SLUG_DENY) and its own
  // site icon is a near-black tile whose few faint dots vanish at 34px. That
  // tile clears the blank-tile floor on measurement but not by eye, and this
  // pack's rule is that a legible monogram beats an illegible mark.
  'JSE:PCWGE', 'TFSA:PCWGE',
  // Found reviewing the 2026-12-11 large-cap sweep by eye. Each mark is real art,
  // just not this listing's: a monogram beats it.
  // Parqet answers FNF (Fidelity National Financial) and FETH (Fidelity's Ether
  // fund) with the SAME tile. Two different firms cannot share one mark, and
  // nothing on it says which of them it belongs to.
  // (FNF has its own slug since, and FETH is filed under Fidelity's funds, so both
  // now resolve; they are in PARQET_WRONG below for the same reason.)
  // Renamed or merged, and the only art carries the OLD company's name.
  'US:HAWK',   // HawkEye 360 — its own icon turns into a white blob, the other is thin type
  'JSE:C4A',   // Cables 4 Africa — a "South Ocean" wordmark (JSE:SOH keeps it)
  // LSE lines the screener now lists under a NEW name while its slug still draws
  // the OLD company's name (renames, reverse takeovers), and nothing else has
  // art for them. Found reviewing the 2026-12-11 re-harvest by eye.
  'LSE:SPDE',  // Spode Group — "Portmeirion"
  'LSE:STAR',  // Star Energy — "IGas Energy"
  'LSE:QHE',   // Quantum Helium — "mosman"
  'LSE:STS',   // STS Global Income & Growth — "Secured Income Fund"
  'LSE:CAS',   // Candessa AI — "insig.ai"
  'LSE:OKP',   // Okopa — "KERAS"
  'LSE:CHP',   // Caledonian Holdings — Vela Technologies' "VT"
  'LSE:CIQ',   // CIQ — Gfinity's "G"
  'LSE:SVNS',  // Solvonis Therapeutics — Graft Polymer's "G"
  'LSE:AGI',   // Potentially AI — Tiger Royalties' mark
  'LSE:0QCR',  // ER Capital — "TIE Kinetix"
  'LSE:0V9B',  // Pinnacle Silver and Gold — Newrange Gold's mark
  'LSE:0M8W',  // Agility Capital — "Thunderbird"
  'LSE:0GTU',  // Nyorda — Tradedoubler's "TD"
  'LSE:0G2O',  // Wetteri — Soprano's script mark
  // Found reviewing the 2026-12-23 sweep by eye. "Listing — the slug it was given":
  // the listing was renamed, merged or listed under a used ticker, and the slug
  // still draws the old company. A monogram beats a mark that names someone else.
  'US:CVSA', // Covista Inc. — adtalem-global-education
  'US:FDGX', // First Digital Acquisition Corp Ltd. — cslm-digital-asset-acquisition-iii
  'US:FTH', // Faeth Therapeutics, Inc. — sensei-biotherapeutics
  'US:GPGI', // GPGI, Inc. — composecure
  'US:KRSA', // Korsana Biosciences, Inc. — cyclerion-therapeutics
  'US:MEDS', // DataMeds AI, Inc. — wellgistics-health
  'US:NXAT', // Nexus Advanced Technologies Inc. — k-wave-media-ltd
  'US:OBX', // Obsidian Therapeutics, Inc. — galera-therapeutics
  'US:OIO', // OIO Group — esgl-limited
  'US:OLOX', // Olenox Industries Inc. — olenox-industries
  'US:ONT', // Onterris, Inc. — montrose-environmental
  'US:PARA', // Parabolic Technologies, Inc. — banzai-international
  'US:PBT', // PBT Land and Minerals, Inc. — permian-basin-royalty-trust
  'US:PLGO', // Pelagos Insurance Capital Limited — fidelis-insurance-limited
  'US:PPLI', // People Incorporated — iac-interactivecorp
  'US:PVLA', // Palvella Therapeutics, Inc. — pieris-pharmaceuticals
  'US:QXL', // Quantum X Labs Inc. — viewbix
  'US:SWRD', // Stewards, Inc. — favo-capital
  'US:TDAY', // USA TODAY Co., Inc. — gannett
  'US:TLWR', // Talawar Tx Inc. — jatt-ii-acquisition
  'US:TRON', // Tron Inc. — srm-entertainment
  'US:TXNM', // TXNM Energy, Inc. — pnm-resources
  'US:VIVS', // VivoSim Labs Inc — organovo
  'US:VLOS', // Velos Acquisition I Corp. — m3-brigade-acquisition-v
  'US:AZR', // Azora Therapeutics, Inc. — blackberry
  'US:BREUF', // Bridgemarq Real Estate Services, Inc. — brookfield
  'US:NKLXF', // Paradigm Gold Corporation — zw-data-action-technologies
  'US:TAAG', // Awareness Group — freedom-holding
  'US:AMIH', // American International Holdings Corp. — american-international
  'US:FBASF', // Fibra Uno Administracion SA de CV Series -11- — deutsche-bank-ag
  'LSE:0MB2', // KME Group — "Intek"
  'LSE:0R4T', // EPH — "ePrice"
  'LSE:0QU2', // Zest — "LVenture"
  'LSE:BUCE', // Buccaneer Energy — "Nostra Terra"
  'US:KMERF', // Komercni banka, a.s. — societe-generale
  'PAR:SPEL', // Fonciere Volta — the UBS keys
  'PAR:SK', // SEB SA — s-e-b
]);

// Slugs that draw a name or a logo the company no longer uses -> what to show
// instead: the icon of its own site, or nothing. By slug rather than by ticker, so
// it covers the company's preference shares and foreign lines too, including ones
// a later harvest finds. Each icon was compared by eye on 2026-12-23.
export const SLUG_NOW = {
  'viacomcbs': '@skydance.com', // Skydance Corporation, Paramount until 2026
  'new-york-mortgage-trust': '@adamasreit.com', // Adamas Trust, Inc.
  'sayona-mining-limited': '@elevra.com', // Elevra Lithium Limited
  'galapagos': '@lakefrontbio.com', // Lakefront Biotherapeutics
  'smart-global': '@penguinsolutions.com', // Penguin Solutions Incorporation
  'aeglea-biotherapeutics': '@spyre.com', // Spyre Therapeutics, Inc
  'meta-financial-group': '@pathward.com', // Pathward Financial, Inc.
  'mindmed': '@definiumtx.com', // Definium Therapeutics, Inc.
  'mednax': '@pediatrix.com', // Pediatrix Medical Group, Inc.
  'world-fuel-services': '@world-kinect.com', // World Kinect Corporation
  'viad': '@pursuitcollection.com', // Pursuit Attractions and Hospitality, Inc.
  'mesa-air-group': '@rjet.com', // Republic Airways Holdings Inc.
  'digital-world-acquisition-corp': '@tmtgcorp.com', // Trump Media & Technology Group Corp.
  'harsco': '@enviri.com', // Enviri Corporation
  'shoe-carnival': '@shoestation.com', // Shoe Station Group, Inc.
  'cybin': '@heluspharma.com', // Helus Pharma Inc.
  'myt-netherlands-parent-bv': '@luxexperience.com', // LuxExperience B.V. Sponsored ADR
  'tiptree': '@tiptreeinc.com', // Tiptree Inc.
  'cgg': '@viridiengroup.com', // Viridien
  'orpea': '@emeis.com', // Emeis
  'ald': '@ayvens.com', // Ayvens
  'unipol': '@unipol.com', // UNIPOL ASSICURAZIONI SPA
  'incitec-pivot-limited': '@dynonobel.com', // Dyno Nobel Limited
  'g-u-d-holdings-limited': '@amotiv.com', // Amotiv Limited
  'auteco-minerals-ltd': '@fireflymetals.com.au', // FireFly Metals Ltd
  'patriot-battery-metals': '@pmet.ca', // PMET Resources Inc. Shs Chess Depository Inter
  'taseko-mines': '@trekormetals.com', // Trekor Metals Limited
  'chesapeake-energy': '@expandenergy.com', // Expand Energy Corporation
  'amerco': '@uhaul.com', // U-Haul Holding Company
  'amerisourcebergen': '@cencora.com', // Cencora, Inc.
  'a-mark-precious-metals': '@gold.com', // Gold.com, Inc.
  'eoh-holdings': '@ioco.tech', // iOCO Limited
  'homechoice-int': '@weaverfintech.com', // Weaver Fintech Ltd.
  'capital-appreciation': '@capitalappreciation.co.za', // Araxi Limited
  'lighthouse-properties': '@lighthouse.mt', // Lighthouse Properties Plc
  'sibanye-stillwater': '@sibanyestillwater.com', // Sibanye Stillwater Limited
  'gci-liberty-series-c-gci': null, // Liberty Capital Corporation
  'ammo': null, // Outdoor Holding Company
  'global-medical-reit-series-a-cumulative-redeemable-preferred-stock': null, // Chiron Real Estate Inc.
  'faurecia': null, // Forvia SE
};
const isRetired = (key) => !TV_SLUG_EXTRA[key] && SLUG_NOW[TV_SLUG[key]] === null;
export const isDenied = (key) => DENY.has(key) || isRetired(key);

// The legibility gate's false rejects, accepted BY EYE: key -> the one source
// whose art is let past the wordmark/type-lockup checks. Those checks measure
// stroke density, and a detailed SYMBOL scores like a line of type — the
// Starbucks siren's hair and crown read as 6 runs/row, the United globe's
// meridians and the Phillips 66 shield's lettering likewise. Size, emptiness and
// the blank-tile output gate still apply. Each was compared at tile size against
// both sources' art on 2026-12-11; Morningstar, SeaWorld, Hanes and Global-e
// were looked at too and stay chips — those really are words.
export const LOCKUP_OK = {
  'US:SBUX': 'parqet',       // siren
  'US:UAL': 'parqet',        // globe
  'US:TENB': 'parqet',       // hexagon outline
  'US:CSWI': 'parqet',       // interlocked diamond
  'US:PSX': 'tradingview',   // shield
  'US:STE': 'tradingview',   // waves (Parqet's is cropped)
  'US:ALLY': 'tradingview',  // "ally" — four letters, reads at 34px
  'US:PM': 'tradingview',    // crest
  'US:CHD': 'tradingview',   // Arm & Hammer roundel
  'US:MGY': 'tradingview',   // magnolia tree (Parqet's is white-on-white)
  'US:FWONK': 'tradingview', 'US:FWONA': 'tradingview',  // Liberty Media's seal
  'US:LLYVA': 'tradingview', 'US:LLYVK': 'tradingview',
  // Crests, trees, globes and roundels, and a few short names in heavy type
  // (2026-12-23). PSM's red arrow and Metro Bank's red M were called blank: they
  // stand out from their ground by hue, not by lightness.
  'US:AIP': 'tradingview', 'US:CARE': 'tradingview', 'US:CENT': 'tradingview', 'US:FAF': 'tradingview',
  'US:GMRS': 'tradingview', 'US:ISLMF': 'tradingview', 'US:JBI': 'tradingview', 'US:MEOH': 'tradingview',
  'US:NNDM': 'tradingview', 'US:NWBO': 'tradingview', 'US:OSBC': 'tradingview', 'US:PDLB': 'tradingview',
  'US:PGC': 'tradingview', 'US:SBC': 'tradingview', 'US:SFIX': 'tradingview', 'US:SIND': 'tradingview',
  'US:SPKKY': 'tradingview', 'US:SPWH': 'tradingview', 'US:SWBI': 'tradingview', 'US:TRMK': 'tradingview',
  'US:TWIN': 'tradingview', 'US:UVV': 'tradingview', 'US:XMAX': 'tradingview', 'LSE:0GWJ': 'tradingview',
  'LSE:0M7V': 'tradingview', 'LSE:0RAD': 'tradingview', 'LSE:CCP': 'tradingview', 'LSE:FEVR': 'tradingview',
  'LSE:KETL': 'tradingview', 'LSE:MTRO': 'tradingview', 'LSE:NWBD': 'tradingview', 'LSE:TPV': 'tradingview',
  'ASX:TWE': 'tradingview', 'FRA:ME9': 'tradingview', 'FRA:PSM': 'tradingview', 'FRA:SDF': 'tradingview',
  'FRA:WCH': 'tradingview',
};

// US keys where Parqet's TICKER-keyed tile is wrong, so the curated slug is used
// first instead. Parqet keys on the bare ticker, and a ticker is recycled when a
// company is delisted: it then answers with the PREVIOUS holder's mark. Others
// came back as a near-blank white card that still clears the gate. Each was
// compared side by side with the slug's art, 2026-12-11.
export const PARQET_WRONG = new Set([
  'US:SPCX',  // an AXS ETF held SPCX before SpaceX
  'US:VG',    // Vonage held VG before Venture Global
  'US:JAN',   // JanOne held JAN before Janus Living
  'US:B',     // an unrelated network mark, not Barrick's
  'US:EQH',   // AXA's mark (Equitable's former parent); the slug has Equitable's
  'US:SONY',  // an unrelated round emblem
  'US:NXT',   // a plain black X; the slug carries Nextracker's own mark
  'US:CCEP', 'US:MGA', 'US:MLI', 'US:PAG',  // blank white cards
  // Cropped art that clears the input gate, then composes to a blank tile — and
  // because it cleared round 1, the slug never got a turn.
  'US:STE', 'US:ALLY',
  // 2026-12-23, the shipped US pack compared with the slugs' art side by side.
  // Another company's mark, because the ticker was used before:
  'US:TEAM',  // Ormat's, not Atlassian's
  'US:GOLD',  // Barrick's; the ticker is Gold.com's now
  'US:BNY',   // a BlackRock trust's; BNY Mellon took the ticker in 2025
  'US:WAT',   // GlobeImmune's, not Waters'
  'US:LPTH',  // an unrelated pair of arcs
  'US:FDMT',  // a white disc
  'US:FNF', 'US:FETH',  // one Fidelity tile for two unrelated Fidelities
  // Blank, washed out, or a company name too small to read at 34px:
  'US:ARWR', 'US:NTRA', 'US:PNW', 'US:GEN', 'US:COR', 'US:CR', 'US:DEI', 'US:HIW', 'US:HAS',
  'US:FFIV', 'US:MTB', 'US:PPG', 'US:SMG', 'US:HL', 'US:MTD', 'US:NOG', 'US:GTY', 'US:GMED',
  'US:FE', 'US:BCH', 'US:BBWI', 'US:DEO', 'US:CINF', 'US:TXT', 'US:CQP', 'US:CMS', 'US:AFG',
  'US:AEP', 'US:AOSL', 'US:LSTR', 'US:PAA', 'US:LII', 'US:GBX', 'US:WPC', 'US:USLM', 'US:NI',
  'US:ZTO', 'US:BDN', 'US:ARLP', 'US:AIZ', 'US:REG', 'US:EXEL', 'US:TREX', 'US:CX', 'US:UDR',
  'US:WRB', 'US:WRBY', 'US:FCNCA', 'US:SWKS', 'US:AEE', 'US:PAC', 'US:DXC', 'US:DTE',
  'US:CHT', 'US:RNR', 'US:E', 'US:POST', 'US:BURL', 'US:SENS', 'US:LASR',
]);

// New US listings normally take the slug's art first (a vector that was looked at,
// against a tile Parqet keys by bare ticker). These are the ones where the slug's
// is the company's former logo, or too dark to see, and Parqet's is right.
export const PARQET_FIRST = new Set([
  'US:ALNT', 'US:ATEX', 'US:CHRD', 'US:FLG', 'US:INVX', 'US:LUCK', 'US:NRIX', 'US:TE',
  'US:WGS', 'US:XPRO', 'US:VNT', 'US:VSEC',
]);

// Tickers that must reuse another key's art. Funds are NOT listed here: a fund
// shows its house's tile (HOUSE_TILE in logo-funds.mjs, `art` in ISSUERS above),
// which is what keeps State Street's range, once five different pictures, as one.
export const CANONICAL_ART = {
  // One company, two listings: these lines have no legible mark of their own
  // (US:ING and US:UL are "type lockup" at both providers; JSE:OEL has no slug),
  // while the home listing ships a good one.
  'US:ING': 'AMS:INGA',   // ING Groep ADR -> Amsterdam
  'US:UL': 'LSE:ULVR',    // Unilever ADR -> London
  'JSE:OEL': 'LSE:OGN',   // Origin Enterprises -> its London line
  'US:NGG': 'LSE:NG',     // National Grid ADR (Parqet's tile is not National Grid's)
  'US:VOD': 'LSE:VOD',    // Vodafone ADR (Parqet's tile is a blank card)
  // Spun off from Honeywell and trades under its name; no source has art of its own.
  'US:HONA': 'US:HON',
  // Yahoo numbers a coin whose short code another coin already has, and a holding
  // added from search is stored under that numbered code. Each checked by name on
  // Yahoo, 2026-12-23. Never strip the digits instead: PEPE24549 is another coin.
  'CRYPTO:TAO22974': 'CRYPTO:TAO',     // Bittensor
  'CRYPTO:ARB11841': 'CRYPTO:ARB', 'CRYPTO:TON11419': 'CRYPTO:TON', 'CRYPTO:UNI7083': 'CRYPTO:UNI',
  'CRYPTO:APT21794': 'CRYPTO:APT', 'CRYPTO:SUI20947': 'CRYPTO:SUI', 'CRYPTO:POL28321': 'CRYPTO:POL',
  'CRYPTO:GRT6719': 'CRYPTO:GRT', 'CRYPTO:STX4847': 'CRYPTO:STX', 'CRYPTO:IMX10603': 'CRYPTO:IMX',
  'CRYPTO:PEPE24478': 'CRYPTO:PEPE', 'CRYPTO:COMP5692': 'CRYPTO:COMP', 'CRYPTO:STRK22691': 'CRYPTO:STRK',
  'CRYPTO:JUP29210': 'CRYPTO:JUP', 'CRYPTO:AERO29270': 'CRYPTO:AERO', 'CRYPTO:MOVE32452': 'CRYPTO:MOVE',
  // Preference shares and second listings the board shows without a logo.
  'US:METAM': 'US:META', 'US:MTB-PL': 'US:MTB', 'US:CHTRP': 'US:CHTR', 'US:SMCIP': 'US:SMCI',
  'US:BMNP': 'US:BMNR', 'US:BFH-PC': 'US:BFH', 'US:DX-PD': 'US:DX',
  'US:PSA-PT': 'US:PSA', 'US:PSA-PU': 'US:PSA',
  'ASX:GLC': 'LSE:GLEN', 'ASX:PAF': 'JSE:PAN', 'ASX:EF2': 'US:UUUU',
  'LSE:AMC': 'LSE:AAF',   // Airtel's mobile-money company
  'LSE:SERN': 'LSE:SQZ',  // Serica Energy's temporary line
  // The board has no logo for this one; it is Oribi's, like ORBIGG.
  'JSE:ORBT30': 'JSE:ORBIGG', 'TFSA:ORBT30': 'JSE:ORBIGG',
};

// Google's favicon service, keyed by domain. It 404s on an unknown host rather
// than inventing a placeholder, which is the property that matters: several
// competing services (icon.horse in particular) answer with a generated letter
// tile at HTTP 200, and three different JSE companies came back byte-identical.
export const faviconUrl = (domain, size = 256) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;

// Icon paths a great many sites serve without declaring them in <head>. These
// live here rather than in the orchestrator so that ALL logo URL construction
// stays in the one file that knows the market rule — the orchestrator must never
// be able to invent a lookup key of its own.
export const WELL_KNOWN_ICON_PATHS = [
  '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png',
  '/favicon.svg', '/favicon.png',
];
export const siteUrl = (domain, path = '/') => `https://www.${domain}${path}`;

// TradingView's symbol art, keyed by the curated slug harvested into
// logo-tv-ids.mjs. This is a VECTOR, which is the whole reason it was added:
// the SA and UK corporate sites publish nothing bigger than a 32x32 favicon
// (measured — Anglo, Sanlam, Implats, Satrix, Nedbank and Woolworths all cap
// there), so every one of them failed the 48px floor no matter which icon
// service asked. An SVG rasterises crisp at any size, so the floor stops being
// the binding constraint.
//
// This does NOT reintroduce the bare-ticker hazard rule #1 exists to prevent.
// The lookup key is a slug, and the slug was resolved by asking the screener
// for one exchange at a time, so JSE:SOL can only carry Sasol's slug. An
// unknown slug returns HTTP 403 from S3 rather than a generated placeholder,
// which is the same property that made Google's favicon service acceptable and
// icon.horse not.
export const tvUrl = (slug) => `https://s3-symbol-logo.tradingview.com/${slug}--big.svg`;

// An ART ID names one picture: a slug, or `@domain` for the icon of that site,
// used where the slug's art is out of date and the company's own is not. The
// domain is typed by hand, so it is as checkable as DOMAIN_BY_KEY.
export const artSource = (art) => (art[0] === '@'
  ? { source: 'favicon', key: 'domain', url: faviconUrl(art.slice(1)), domain: art.slice(1), picked: true }
  : { source: 'tradingview', key: 'slug', url: tvUrl(art) });

// Slug namespaces that are CATEGORY art, not brand art. TradingView answers for
// the SPDR sector funds with `sector/energy`, `sector/financial` and friends —
// a generic pictogram for the sector, the same file for every issuer's energy
// fund. XLE shipped a teal pinwheel that is not State Street's mark and not any
// company's mark; the only reason the other nine sector funds looked right is
// that CANONICAL_ART already pinned them to SPY, which masked the problem.
//
// `crypto/` is deliberately NOT here: those are per-coin marks, not a category.
const GENERIC_SLUG_NS = /^(sector|country|provider|type)\//;
export const isGenericSlug = (slug) => GENERIC_SLUG_NS.test(String(slug || ''));

// Keys where TradingView's slug is a DIFFERENT COMPANY'S mark. Every entry was
// found mechanically, not by eye: `logo-slug-conflicts.test.mjs` reports any
// slug claimed by two keys whose own domains differ, which is the signature of
// exactly this bug. A denied key falls back to its domain, then to its issuer
// sibling — never to the wrong brand.
//
// This is the bare-ticker hazard wearing a different hat, so it gets the same
// treatment: the fix is written down, human-readable, and guarded by a test
// that fails when a re-harvest introduces a new one.
// Slugs the harvester cannot find because the screener no longer LISTS the
// instrument — suspended, taken private, or renamed — while the CDN still
// carries its art. Hand-maintained on purpose: logo-tv-ids.mjs is generated and
// a hand-edit there would be erased by the next harvest.
//
// Each was confirmed to exist (the CDN 403s on an unknown slug) and to be the
// right company by eye on the contact sheet. These win over the harvested map.
export const TV_SLUG_EXTRA = {
  'JSE:BAW': 'barloworld-ltd',
  'JSE:MUR': 'murray-and-roberts-hldgs',
  'JSE:INV': 'invicta-holdings',
  'JSE:PSV': 'psv-holdings',
  'JSE:ASR': 'assore',
  'JSE:AVL': 'advanced-health',
  'JSE:GPI': 'grand-parade-inv',     // the venue lists Grand Parade as GPL, the app holds GPI
  // NOT pinned, deliberately. Both slugs exist and both are unverifiable: the
  // screener cannot confirm a delisted line, and the art does not identify
  // itself either — `tower-property-fund` renders an "RDC" wordmark (Tower was
  // taken over by RDC Properties) and `kibo-energy` is an abstract mark naming
  // no company. Every other entry above was accepted because the rendered mark
  // states its own name. A monogram beats a mark nobody can vouch for.
  //   'JSE:TWR': 'tower-property-fund',
  //   'JSE:KGD': 'kibo-energy',
  'LSE:FXPO': 'ferrexpo',
  'LSE:HSV': 'homeserve',
  'LSE:AVST': 'avast',
  // The slug belongs to someone else (a former parent, a shell company, a bank with
  // the same initials), or is a wordmark too thin to read where the company's own
  // site icon is its symbol. By eye, 2026-12-23. For a renamed company see SLUG_NOW.
  'JSE:CLS': '@clicks.co.za', 'JSE:PPH': '@pepkor.co.za',
  'JSE:LHG': '@lighthouse.mt',
  'JSE:CRG': '@cargocarriers.co.za', 'JSE:RTO': '@rextrueform.com',
  'US:BATRA': '@bravesholdings.com', 'US:BATRK': '@bravesholdings.com',
  'US:KDK': '@kodiak.ai', 'US:AGLT': '@agilityrobotics.com', 'US:NWCL': '@newcleo.com',
  'US:TRLN': '@treeline.bio', 'US:STRZ': '@starz.com', 'US:XIFR': '@xplrinfrastructure.com',
  'US:GLBE': '@global-e.com', 'US:MORN': '@morningstar.com',
  // Listed without any logo, or with a former company's.
  'US:HZN': '@brighthorizonenergy.com', 'US:VYLR': '@vylor.com', 'US:JMKE': '@jerseymikes.com',
  'US:MBGL': '@mobilityglobal.com', 'US:ECO': '@okeanisecotankers.com', 'US:AVRX': '@averetx.com',
  'US:BRVE': '@braveheart.bio', 'US:PBLS': '@parabilismed.com', 'US:LYCA': '@lyciatx.com',
  'US:IOND': '@ionicdigital.com', 'ASX:FDC': '@fdcbuilding.com.au', 'LSE:0ANT': '@anthropic.com',
  // Funds whose house has no logo on the board.
  'US:LYR': '@lyricalam.com', 'US:VVPL': '@vulcanvaluepartners.com', 'US:POMG': '@primecap.com',
  'US:STBF': '@performancetrust.com', 'US:NDAA': '@ndr.com', 'US:HFA': '@newagealpha.com',
  'US:SEQ': '@sequoiafund.com', 'FRA:LQEU': '@laiqon.com', 'FRA:UQV2': '@union-investment.de',
  'FRA:C9DY': '@umweltbank.de',
  'ASX:L1G': '@l1.com.au', 'ASX:3DA': '@amaeroinc.com', 'ASX:BJY': '@barrenjoey.com',
  'LSE:EVR': '@evraz.com',
  // JSE funds the board lists without any logo.
  'JSE:AGOGE': '@allangray.co.za', 'TFSA:AGOGE': '@allangray.co.za',
  'JSE:AWWHC': '@anchorcapital.co.za', 'TFSA:AWWHC': '@anchorcapital.co.za',
  'JSE:ADXWWE': '@adviceworx.co.za', 'TFSA:ADXWWE': '@adviceworx.co.za',
};

export const TV_SLUG_DENY = new Set([
  // Valterra Platinum demerged from Anglo American in 2025; the slug is stale
  // and still points at the former parent's mark.
  'JSE:VAL',
  // Porsche AG (P911) and Porsche SE (PAH3) are two listed entities sharing the
  // holding company's slug. PAH3 keeps it; P911 is the operating carmaker.
  'FRA:P911',
]);

// Marks that belong to a fund range's PARENT or to an unrelated firm, which the
// screener hands out to South African funds. This is a slug list rather than a
// key list on purpose: keyed entries had to be re-listed every time the harvest
// covered another fund in the same range (FNB's ETFs alone arrived in three
// waves), and the failure mode of forgetting is a wrong company's logo.
//
// Scoped to JSE/TFSA keys that `issuerFor()` recognises as funds, so the parent
// itself is untouched: `JSE:FSR` IS FirstRand and keeps `firstrand-ltd`, while
// `JSE:FNB500` and `JSE:NFETNQ` do not. The denied funds fall back to their
// issuer's domain and then to the domain-sibling pass, which is where the real
// FNB, NewFunds, Coronation and EasyETFs marks come from.
export const SLUG_NEVER_FOR_SA_FUND = new Set([
  'firstrand-ltd',            // FNB's and NewFunds' ranges -> the parent bank
  'absa-bank-ltd-pref',       // NewFunds' dollar tracker -> an Absa pref share
  'vge-actively-managed-etf', // one placeholder across Coronation, Reitway, Vunani
  '10x-genomics',             // 10x Genomics Inc, a US biotech — not 10X Investments
  'paribas',                  // EasyETFs' BNP-managed fund, sold as an EasyETFs fund
]);

// The single answer to "which slug does this key actually use". chainFor and the
// conflict test both read it, so the test can never disagree with the pipeline
// about what shipped.
export function effectiveSlugFor(market, ticker) {
  const key = `${market}:${ticker}`;
  if (isDenied(key) || TV_SLUG_DENY.has(key)) return null;
  const found = TV_SLUG_EXTRA[key] || TV_SLUG[key] || FUND_SLUG[key];
  const slug = (found && SLUG_NOW[found]) || found;
  if (!slug || isGenericSlug(slug)) return null;
  if (FUND_MARKETS.has(market) && issuerFor(ticker) && SLUG_NEVER_FOR_SA_FUND.has(slug)) return null;
  return slug;
}

// Sources marked round 2 are only fetched for keys that round 1 left without
// good art. That is what keeps an already-accepted mark from being churned:
// the US pack is Parqet's and stays Parqet's, and TradingView only fills the
// holes it left (the ETFs the owner reported as missing). `slugFirst` turns that
// round for US keys that have no tile yet: with nothing to churn, the vector that
// was looked at goes before the ticker-keyed tile that was not.
export function chainFor(market, ticker, { slugFirst = false } = {}) {
  const out = [];
  const key = `${market}:${ticker}`;
  if (isDenied(key)) return out;
  const slug = effectiveSlugFor(market, ticker);
  const tv = slug ? artSource(slug) : null;
  // A site named by hand is the answer, not one candidate among several.
  if (slug && slug[0] === '@') return [tv];
  if (market === 'CRYPTO') {
    const id = CRYPTO_ID[String(ticker).replace(/-USD$/i, '').toUpperCase()];
    // Stock APIs are deliberately absent here: FMP's SOL.png is ReneSola.
    if (id) out.push({ source: 'cryptocurrency-icons', key: 'coin', url: `${CRYPTO_CDN}/${id}.png` });
    // The spothq icon set stopped being updated years ago, so every coin newer
    // than about 2021 (Sui, Celestia, Sei, Aptos, Bittensor...) has no entry at
    // all. TradingView carries them and is checked second so the existing 26
    // coin marks are left exactly as they are.
    if (tv) out.push({ ...tv, round: 2 });
    return out;
  }
  if (market === 'US') {
    // A recycled or blank Parqet tile: the slug is the only source, in round 1.
    if (PARQET_WRONG.has(key)) {
      if (tv) out.push(tv);
      return out;
    }
    // FMP removed: it is the source of the rejected art (three iShares variants,
    // a bare cropped "i", blank-white QQQ/ARKK). Parqet at size=256 returns
    // high-quality pre-composed brand tiles.
    const parqet = { source: 'parqet', key: 'ticker', url: `https://assets.parqet.com/logos/symbol/${encodeURIComponent(ticker)}?format=png&size=256` };
    if (tv && slugFirst && !PARQET_FIRST.has(key)) out.push(tv, { ...parqet, round: 2 });
    else {
      out.push(parqet);
      if (tv) out.push({ ...tv, round: 2 });
    }
    return out;
  }
  // Every other market: the curated vector first, then the company's own
  // domain, then ISIN, then the managing house. Never a bare ticker.
  if (tv) out.push(tv);
  const domain = domainFor(market, ticker);
  if (domain) {
    out.push({ source: 'favicon', key: 'domain', url: faviconUrl(domain), domain });
    out.push({ source: 'site', key: 'domain', domain, round: 2 });
  }
  const isin = ISIN_BY_TICKER[key];
  if (isin) out.push({ source: 'parqet-isin', key: 'isin', url: `https://assets.parqet.com/logos/isin/${isin}?format=png&size=256` });
  return out;
}
