import { normalizeHeading } from './headings'

/**
 * Places that show up in resumes: countries, US states and provinces, and
 * the larger cities. A capitalized word alone could be a company as well as a
 * city, so knowing the common names settles most cases; the rest is left to
 * the position on the page.
 */

const COUNTRIES = `italia|italy|spain|espana|spagna|france|francia|frankreich|germany|germania|deutschland|allemagne|alemania
|austria|osterreich|switzerland|svizzera|schweiz|suisse|portugal|portogallo|belgium|belgio|belgique|netherlands|the netherlands
|paesi bassi|olanda|luxembourg|lussemburgo|ireland|irlanda|united kingdom|regno unito|reino unido|royaume uni|uk|great britain
|england|inghilterra|scotland|scozia|wales|northern ireland|denmark|danimarca|sweden|svezia|norway|norvegia|finland|finlandia
|iceland|poland|polonia|polska|czech republic|czechia|repubblica ceca|slovakia|hungary|ungheria|romania|bulgaria|greece|grecia
|croatia|croazia|slovenia|serbia|albania|ukraine|ucraina|russia|turkey|turchia|estonia|latvia|lithuania|malta|cyprus|cipro
|united states|united states of america|usa|us|stati uniti|estados unidos|etats unis|canada|mexico|messico|brazil|brasile|brasil
|argentina|chile|cile|colombia|peru|uruguay|venezuela|ecuador|china|cina|hong kong|taiwan|japan|giappone|south korea|korea|india
|pakistan|bangladesh|sri lanka|nepal|indonesia|malaysia|singapore|thailand|vietnam|philippines|australia|new zealand|nuova zelanda
|israel|israele|united arab emirates|emirati arabi uniti|uae|saudi arabia|qatar|kuwait|lebanon|jordan|egypt|egitto|morocco|marocco
|tunisia|algeria|nigeria|kenya|ghana|ethiopia|south africa|sudafrica|senegal`

const REGIONS = `california|texas|florida|new york|washington|massachusetts|illinois|pennsylvania|ohio|georgia|north carolina
|south carolina|michigan|new jersey|virginia|arizona|tennessee|indiana|missouri|maryland|wisconsin|colorado|minnesota|alabama
|louisiana|kentucky|oregon|oklahoma|connecticut|utah|iowa|nevada|arkansas|mississippi|kansas|new mexico|nebraska|idaho
|west virginia|hawaii|new hampshire|maine|montana|rhode island|delaware|south dakota|north dakota|alaska|vermont|wyoming
|ontario|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|lombardia|lombardy|piemonte|piedmont|veneto|lazio
|toscana|tuscany|campania|puglia|sicilia|sicily|sardegna|sardinia|liguria|calabria|emilia romagna|umbria|marche|abruzzo|basilicata
|molise|friuli venezia giulia|trentino alto adige|valle d aosta|cataluna|catalonia|andalucia|bayern|bavaria|hessen|bretagne
|new south wales|victoria|queensland|maharashtra|karnataka`

/** Two-letter US states and Canadian provinces. Italian provinces come in parentheses: "Torino (TO)". */
const STATE_CODES = new Set(
  (
    'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD ' +
    'TN TX UT VT VA WA WV WI WY DC ON QC BC AB MB SK NS NB UK US USA UAE NSW VIC QLD'
  ).split(' '),
)

const CITIES = `new york|new york city|nyc|los angeles|chicago|houston|phoenix|philadelphia|san antonio|san diego|dallas|san jose|austin
|san francisco|san francisco bay area|seattle|denver|boston|detroit|nashville|portland|las vegas|baltimore|milwaukee|atlanta|miami
|minneapolis|cleveland|pittsburgh|cincinnati|orlando|tampa|st louis|sacramento|kansas city|charlotte|indianapolis|columbus|raleigh
|salt lake city|new orleans|palo alto|mountain view|cupertino|menlo park|redmond|cambridge|oakland|sunnyvale|santa clara|honolulu
|toronto|montreal|vancouver|calgary|ottawa|edmonton|mexico city|guadalajara|monterrey|bogota|medellin|lima|santiago|buenos aires
|montevideo|sao paulo|rio de janeiro|brasilia|caracas|quito|london|londra|londres|manchester|birmingham|leeds|liverpool|bristol
|sheffield|newcastle|nottingham|oxford|edinburgh|glasgow|cardiff|belfast|dublin|dublino|cork|galway|paris|parigi|lyon|marseille
|toulouse|nice|nantes|bordeaux|lille|strasbourg|montpellier|rennes|grenoble|berlin|berlino|hamburg|munich|munchen|monaco di baviera
|cologne|koln|frankfurt|frankfurt am main|francoforte|stuttgart|dusseldorf|leipzig|dortmund|essen|bremen|dresden|hannover|nuremberg
|nurnberg|bonn|mannheim|karlsruhe|vienna|wien|graz|linz|salzburg|innsbruck|zurich|zurigo|geneva|geneve|ginevra|basel|basilea|bern
|lausanne|losanna|lugano|amsterdam|rotterdam|the hague|utrecht|eindhoven|brussels|bruxelles|antwerp|ghent|madrid|barcelona
|barcellona|valencia|sevilla|siviglia|zaragoza|malaga|bilbao|granada|alicante|lisbon|lisboa|lisbona|porto|copenhagen|copenaghen
|stockholm|stoccolma|gothenburg|oslo|helsinki|reykjavik|warsaw|varsavia|warszawa|krakow|cracovia|wroclaw|gdansk|poznan|prague|praga
|praha|brno|bratislava|budapest|bucharest|bucarest|cluj napoca|timisoara|sofia|athens|atene|thessaloniki|zagreb|zagabria|ljubljana
|lubiana|belgrade|belgrado|tirana|kyiv|kiev|lviv|moscow|mosca|saint petersburg|istanbul|ankara|tallinn|riga|vilnius|valletta
|nicosia|tel aviv|jerusalem|dubai|abu dhabi|doha|riyadh|beirut|amman|cairo|casablanca|rabat|tunis|tunisi|algiers|lagos|abuja|nairobi
|accra|addis ababa|cape town|johannesburg|dakar|mumbai|delhi|new delhi|bangalore|bengaluru|hyderabad|chennai|kolkata|pune|ahmedabad
|noida|gurgaon|gurugram|karachi|lahore|islamabad|dhaka|colombo|kathmandu|beijing|pechino|shanghai|shenzhen|guangzhou|chengdu
|hangzhou|taipei|tokyo|osaka|kyoto|seoul|busan|bangkok|hanoi|ho chi minh city|kuala lumpur|jakarta|manila|singapore|hong kong
|sydney|melbourne|brisbane|perth|adelaide|canberra|auckland|wellington
|roma|rome|milano|milan|napoli|naples|torino|turin|palermo|genova|genoa|bologna|firenze|florence|bari|catania|venezia|venice|verona
|messina|padova|padua|trieste|brescia|parma|taranto|prato|modena|reggio calabria|reggio emilia|perugia|ravenna|livorno|rimini
|cagliari|foggia|ferrara|salerno|latina|monza|bergamo|siracusa|pescara|trento|bolzano|vicenza|terni|novara|piacenza|ancona|udine
|arezzo|cesena|lecce|pesaro|la spezia|alessandria|pisa|pistoia|lucca|treviso|como|varese|sassari|caserta|asti|cremona|pavia|cosenza
|massa|carrara|trapani|ragusa|potenza|matera|catanzaro|campobasso|l aquila|aosta|savona|imperia|cuneo|biella|vercelli|lecco|lodi
|mantova|rovigo|belluno|pordenone|gorizia|forli|siena|grosseto|viterbo|rieti|frosinone|macerata|ascoli piceno|chieti|teramo
|avellino|benevento|brindisi|barletta|andria|trani|crotone|vibo valentia|agrigento|caltanissetta|enna|nuoro|oristano|olbia|sondrio
|ivrea|sesto san giovanni|segrate|assago|rho|mestre|empoli|faenza|imola|carpi|sassuolo
|aachen|augsburg|wiesbaden|munster|mainz|kiel|freiburg|heidelberg|darmstadt|potsdam|ulm|regensburg|wurzburg|bochum|wuppertal|bielefeld
|duisburg|braunschweig|magdeburg|erfurt|rostock|kassel|jena|gottingen|wolfsburg|ingolstadt|erlangen|saarbrucken|oldenburg|osnabruck
|murcia|palma|palma de mallorca|las palmas|cordoba|valladolid|vigo|gijon|vitoria|a coruna|elche|oviedo|santander|pamplona|san sebastian
|donostia|almeria|burgos|salamanca|albacete|getafe|leganes|castellon|tarragona|girona|lleida|cadiz|huelva|jaen|toledo|logrono|badajoz
|cartagena|alcala de henares|reims|le havre|saint etienne|toulon|dijon|angers|nimes|villeurbanne|clermont ferrand|aix en provence
|brest|limoges|amiens|metz|besancon|orleans|rouen|mulhouse|caen|avignon|poitiers|la rochelle|annecy|versailles|nanterre
|boulogne billancourt|york|brighton|southampton|portsmouth|leicester|coventry|exeter|norwich|plymouth|swansea|aberdeen|dundee
|milton keynes|sunderland|wolverhampton|fort worth|jacksonville|memphis|louisville|albuquerque|tucson|fresno|omaha|buffalo|rochester
|madison|ann arbor|boulder|durham|richmond|jersey city|newark|long beach|irvine|santa monica|pasadena|san mateo|berkeley|tulsa
|oklahoma city|plano|scottsdale|boise|spokane|tacoma|bellevue|providence|worcester|hartford|new haven|des moines|grand rapids
|coimbra|braga|aveiro|leuven|liege|bruges|malmo|uppsala|aarhus|bergen|trondheim|tampere|espoo|turku|delft|groningen|leiden|haarlem
|breda|tilburg|nijmegen|maastricht|lodz|katowice|winterthur|st gallen|luzern|lucerne`

const names = (list: string): string[] => list.split('|').map((name) => name.trim())
const WIDE = new Set([...names(COUNTRIES), ...names(REGIONS)])
const ALL = new Set([...WIDE, ...names(CITIES)])

/** A city, region or country by name, in the common European spellings. */
export function isKnownPlace(text: string): boolean {
  return ALL.has(normalizeHeading(text))
}

/** What follows the comma in "Austin, TX" or "Milan, Italy". */
export function isStateOrCountry(text: string): boolean {
  return STATE_CODES.has(text.trim()) || WIDE.has(normalizeHeading(text))
}
