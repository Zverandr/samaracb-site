<?php
/**
 * API меток карты Самарской области для обычного шаред-хостинга (PHP 7.4+).
 *
 *   GET     /api/markers   → {"markers":[{"name":"…","civ":"…","loc":"LO53CF"}, …]}
 *   POST    /api/markers   → тело {"name":"…","civ":"…","loc":"LO53CF"}
 *                            добавляет метку и перезаписывает data/markers.json
 *                            civ — гражданский позывной (необязателен).
 *                            Имена людей не принимаются и не хранятся.
 *                            В базе хранится только QTH-локатор (QRA, 12 знаков);
 *                            широта и долгота не сохраняются, а вычисляются из него.
 *                            Для совместимости старый клиент может прислать lat/lon —
 *                            из них будет вычислен локатор.
 *   OPTIONS /api/markers   → CORS preflight
 *
 * Проверки при POST (ошибки: {error:"…"}):
 *   bad callsign      — name не российский позывной (R4HMR, RA3XXX, R4HXX, …/P);
 *   duplicate callsign— такой позывной уже есть в базе (HTTP 409);
 *   bad civilian      — civ содержит нецензурные слова;
 *   outside region    — координаты вне границы России (data/country.json).
 *
 * Принадлежность позывного к субъекту РФ не проверяется: метку можно
 * поставить в любой точке России. Район позывного (серия «цифра + первая
 * буква», R4HMR → 4H) остаётся справочной информацией; таблица серий
 * и упрощённые границы субъектов лежат в data/call-areas.json.
 *
 * Файл работает и по прямому адресу /api/markers.php — клиент пробует оба
 * варианта, поэтому mod_rewrite не обязателен.
 *
 * Требования: PHP 7.4+, каталог data/ должен быть доступен на запись.
 * Защита: задайте $API_TOKEN (или переменную окружения MARKERS_API_TOKEN),
 * тогда POST будет приниматься только с заголовком X-Api-Token.
 */
declare(strict_types=1);

$ROOT         = dirname(__DIR__);
$MARKERS_FILE = $ROOT . '/data/markers.json';
$RATE_FILE    = $ROOT . '/data/.markers-rate.json';

/* ── настройки ─────────────────────────────────────────────────────────── */
$API_TOKEN    = '';     // ← пусто = без токена; иначе POST только с X-Api-Token
$MAX_MARKERS  = 5000;   // предохранитель от бесконечного роста файла
$MIN_INTERVAL = 3;      // секунд между POST с одного IP (0 = выключить)
$MAX_PER_HOUR = 30;     // максимум POST с одного IP за час (0 = выключить)
$MAX_CIV      = 40;     // максимум символов в гражданском позывном

$envToken = getenv('MARKERS_API_TOKEN');
if (is_string($envToken) && $envToken !== '') {
    $API_TOKEN = $envToken;
}

/* ── общие заголовки ───────────────────────────────────────────────────── */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Api-Token');
header('Access-Control-Max-Age: 600');

function send_json(int $code, array $data): void
{
    http_response_code($code);
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        $json = '{"error":"encode failed"}';
    }
    header('Content-Length: ' . strlen($json));
    echo $json;
    exit;
}

/** Убирает управляющие символы, лишние пробелы и ограничивает длину. */
function clean_name($value, int $max, string $fallback = 'Метка'): string
{
    $name = is_string($value) ? $value : '';
    if (!preg_match('//u', $name)) {
        $name = '';
    }
    $name = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $name);
    $name = preg_replace('/\s+/u', ' ', (string) $name);
    $name = trim((string) $name);
    if ($name === '') {
        $name = $fallback;
    }
    if (function_exists('mb_substr')) {
        if (mb_strlen($name, 'UTF-8') > $max) {
            $name = mb_substr($name, 0, $max, 'UTF-8');
        }
    } else {
        // без mbstring считаем символы UTF-8 через PCRE
        if (preg_match_all('/./us', $name, $chars) > $max) {
            $name = implode('', array_slice($chars[0], 0, $max));
        }
    }
    return $name;
}

/** Локатор Maidenhead (по умолчанию 4 пары: LO53CF). */
function maidenhead($lat, $lon, int $pairs = 4): string
{
    $pairs = max(1, min(6, $pairs));
    $lo    = (float) $lon + 180.0;
    $la    = (float) $lat + 90.0;
    $w     = 20.0;
    $h     = 10.0;
    $out   = '';
    for ($i = 0; $i < $pairs; $i++) {
        if ($i % 2 === 0) {
            $cap = $i === 0 ? 17 : 23;
            $a = (int) min($cap, max(0, (int) floor($lo / $w)));
            $b = (int) min($cap, max(0, (int) floor($la / $h)));
            $out .= chr(65 + $a) . chr(65 + $b);
            $lo -= $a * $w;
            $la -= $b * $h;
            $w /= 10;
            $h /= 10;
        } else {
            $a = (int) min(9, max(0, (int) floor($lo / $w)));
            $b = (int) min(9, max(0, (int) floor($la / $h)));
            $out .= $a . $b;
            $lo -= $a * $w;
            $la -= $b * $h;
            $w /= 24;
            $h /= 24;
        }
    }
    return $out;
}

/** Проверяет и нормализует Maidenhead; пустая строка — локатор не распознан. */
function clean_loc($value): string
{
    if (!is_string($value)) {
        return '';
    }
    $loc = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $value));
    if (strlen($loc) > 12) {
        $loc = substr($loc, 0, 12);
    }
    if (!preg_match('/^[A-R]{2}[0-9]{2}([A-X]{2}([0-9]{2}([A-X]{2}([0-9]{2})?)?)?)?$/', $loc)) {
        return '';
    }
    return $loc;
}

/** Центр квадрата Maidenhead (4–12 знаков). */
function loc_center(string $loc): ?array
{
    $s = strtoupper($loc);
    $n = strlen($s);
    if ($n < 4 || $n % 2 !== 0) {
        return null;
    }
    $lon = -180.0;
    $lat = -90.0;
    $w   = 20.0;
    $h   = 10.0;
    $cw  = 0.0;
    $ch  = 0.0;
    for ($i = 0; $i < $n; $i += 2) {
        $a = $s[$i];
        $b = $s[$i + 1];
        if ($i % 4 === 0) {
            $cap = $i === 0 ? 18 : 24;
            $ai  = ord($a) - 65;
            $bi  = ord($b) - 65;
            if ($ai < 0 || $ai >= $cap || $bi < 0 || $bi >= $cap) {
                return null;
            }
            $lon += $ai * $w;
            $lat += $bi * $h;
            $cw   = $w;
            $ch   = $h;
            $w   /= 10.0;
            $h   /= 10.0;
        } else {
            if ($a < '0' || $a > '9' || $b < '0' || $b > '9') {
                return null;
            }
            $lon += ((int) $a) * $w;
            $lat += ((int) $b) * $h;
            $cw   = $w;
            $ch   = $h;
            $w   /= 24.0;
            $h   /= 24.0;
        }
    }
    return ['lat' => $lat + $ch / 2, 'lon' => $lon + $cw / 2];
}

/** Достраивает Maidenhead до 12 знаков центром текущего квадрата. */
function loc12(string $loc): string
{
    if (strlen($loc) === 12) {
        return $loc;
    }
    $c = loc_center($loc);
    return $c ? maidenhead($c['lat'], $c['lon'], 6) : '';
}

/* ── проверка данных метки ─────────────────────────────────────────────── */

/** Российский позывной (цифра района 0–9): R4HMR, RA3XXX, R4HXX, …/P. */
function clean_callsign($value): string
{
    if (!is_string($value)) {
        return '';
    }
    $s = strtoupper((string) preg_replace('/\s+/u', '', $value));
    $s = str_replace(['‐', '‑', '–', '—', '-'], '/', $s);
    return preg_match('/^(R[A-Z]?|U[A-I])[0-9][A-Z]{1,4}(\/(P|M|MM|QRP))?$/', $s) ? $s : '';
}

/** Позывной без суффикса — для поиска дублей. */
function callsign_base(string $callsign): string
{
    $parts = explode('/', strtoupper(trim($callsign)));
    return $parts[0];
}

/** Нижний регистр для UTF-8 без зависимости от mbstring. */
function ru_lower(string $s): string
{
    static $map = null;
    if ($map === null) {
        $up   = preg_split('//u', 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', -1, PREG_SPLIT_NO_EMPTY);
        $lo   = preg_split('//u', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя', -1, PREG_SPLIT_NO_EMPTY);
        $map  = [];
        foreach ($up as $i => $ch) {
            $map[$ch] = $lo[$i];
        }
        foreach (range('A', 'Z') as $ch) {
            $map[$ch] = strtolower($ch);
        }
    }
    return strtr($s, $map);
}

/** Первая буква заглавная (для «Иван»). */
function ru_ucfirst(string $s): string
{
    static $map = null;
    if ($map === null) {
        $lo  = preg_split('//u', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя', -1, PREG_SPLIT_NO_EMPTY);
        $up  = preg_split('//u', 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', -1, PREG_SPLIT_NO_EMPTY);
        $map = [];
        foreach ($lo as $i => $ch) {
            $map[$ch] = $up[$i];
        }
        foreach (range('a', 'z') as $ch) {
            $map[$ch] = strtoupper($ch);
        }
    }
    $chars = preg_split('//u', $s, -1, PREG_SPLIT_NO_EMPTY);
    if (!$chars) {
        return $s;
    }
    $chars[0] = isset($map[$chars[0]]) ? $map[$chars[0]] : $chars[0];
    return implode('', $chars);
}

/** Традиционные имена: ключ в нижнем регистре → написание с заглавной буквы. */
function ru_names(): array
{
    static $set = null;
    if ($set === null) {
                $raw = 'абай абакар абдул абдула абдулазиз абдулкадир абдулла абдуллах абдулло абдурахман абдурашид '
            . 'абдуррахман абдусалам абидат абрам абубакар абубакир абубакр абузар август августа авдей авдотья '
            . 'авенир авраам аврора агата агафия агафон агафья агзам аглая агнесса агния аграфена агриппина ада '
            . 'адам аделаида аделина аделия адель аделя адиль адиля адиса адия адлан адольф адриан адриана аза '
            . 'азалия азамат азат азиз азиза азим азнаур азрет аида аиша айбулат айвар айгиз айгуль айдамир айдана '
            . 'айдар айдын айдыс айжан айза айзанат айзат айзиля айла айлана айлина айман айна айнагуль айназ айнур '
            . 'айнура айрат айсель айсен айслу айсу айсылу айтал айталина айхан айша айшат айше аким аклима акрам '
            . 'аксинья акулина алан алана алдар алевтина алек алекс алексан александр александра александрина '
            . 'алексей алексий алексия алёна алеся алёша алжанат али алиана алиасхаб алибек алие алий алим алима '
            . 'алимжан алимхан алина алинур алиса алисия алихан алия алла алмаз алмас алсу алтана алтынай альбек '
            . 'альберт альбина альвина альма альмир альмира альфина альфинур альфир альфира альфия альфред аля '
            . 'амалия амаль аман амангельды амгалан амелия амилия амиля амин амина аминат амира амиран амирхан амур '
            . 'анаит ананий анар анара анас анастасия анатолий анвар анвер ангелина андраник андрей андриан андрюша '
            . 'анета анжела анжелика анжелина анзор анис аниса анисат анисим анисия анисья анита ания анна ансар '
            . 'антон антонида антоний антонина ануар ануза анфиса анфия аполлинария апти арам арби ардан арзу '
            . 'ариадна ариана арианна арина аристарх ариф аркадий арман армен арнольд арон арсалан арсен арсений '
            . 'арсентий арслан арсланбек артём артемий артур арутюн архип арюна асад асадулла асан асгат асель асет '
            . 'асия асият аскар аскат аскер асламбек аслан асланбек асма астемир асхаб асхат ася аурика афанасий '
            . 'афанасия афина ахат ахмад ахмат ахмед ахмет ахнаф ацамаз ашот ашура аэлита аюб аюна аюр аяз аян аяна '
            . 'аяс багаудин бадма баир байрам байсангур барият басир бато батор батраз батыр бахтияр башир баярма '
            . 'бекхан белла берта беслан бибинур билал билол билял бислан богдан богдана болат борис борислав '
            . 'бронислав бронислава булат бурлият буян бэла вагиз вагиф вадим вакиль валентин валентина валериан '
            . 'валерий валерия валерьян вали валид вальтер ванда ванесса ваня варвара варис вартан василий василина '
            . 'василиса василь василя васима васса вася ваха вахид венедикт венер венера вениамин вера вероника '
            . 'вика викентий виктор викторина виктория вилен вилена виль вильгельм вильдан винер виола виолетта '
            . 'виссарион висхан вита виталий виталина витя влада владилен владимир владислав владислава владлен '
            . 'владлена влас вова вольдемар всеволод вячеслав габдулла габдулхак гавриил гаджи гаджимагомед '
            . 'гаджимурад газиз газинур гайса гайша галей гали галим галима галимат галина галинур галия гамзат '
            . 'гамид гарик гарри гасан гафур гаяз гаянэ геворг геннадий генриетта генрих георг георгий гера геральд '
            . 'герасим герман гертруда глафира глеб гор гордей гоша градислава грант григорий гузалия гузелия '
            . 'гузель гулия гульгена гульдар гульмира гульназ гульназира гульнар гульнара гульниса гульнур гульсара '
            . 'гульсина гульсум гульфина гульфира гульфия гульчачак гульчира гульшат гумар гумер гурий гусейн гусен '
            . 'гусман гюльнара давид давуд давыд дагмара далгат далер дамир дамира дана даниель даниил данила данир '
            . 'данис даниэла даниэлла даниэль дания даниял данияр дари дарима дарина дария дарья дарьяна дауд даша '
            . 'даян даяна дементий демид демьян денис джабраил джамал джамбулат джамиль джамиля дженнет джульетта '
            . 'дзерасса диана диас диляра дим дима димитрий дина динар динара динис динислам дисана дмитрий добрыня '
            . 'доминик доминика домна доржи дулма ева евангелина евгений евгения евдоким евдокия евлампия евсей '
            . 'евстафий евстолия егор екатерина елена елизавета елизар елисавета елисей емельян еремей ержан ерлан '
            . 'ермек ермолай ерофей есения ефим ефимия ефрем ефросиния ефросинья жан жанетта жанна жарадат жаргал '
            . 'жаслан жасмин жасмина женя забир загидат загир загра заира зайнаб зайнап зайнулла зайтуна закария '
            . 'заки закир закира закия залим залина залифа замир замира зара зарема зарета зарина зарипат зариф '
            . 'зарифа зарият заур заурбек захар захра зейнаб зелимхан земфира зилия зиля зинаида зиннур зиновий '
            . 'зиновия зинфира зита зифа злата златослава зоригто зоя зубайда зубайр зулейха зулихан зульфат '
            . 'зульфира зульфия зумруд зура зураб зуфар зухра ибрагим иван иванна иветта игнат игнатий игорь ида '
            . 'идар идель идея идрис изабелла измаил изольда илана илария илез илина илия илларион илона ильвина '
            . 'ильвир ильгам ильгиз ильгиза ильгизар ильдан ильдар ильдус ильмир ильмира ильназ ильнар ильнара '
            . 'ильнур ильсия ильсияр ильсур ильфат ильфир ильхам ильшат илья ильяс илюза иляна имам иман имран инал '
            . 'инга индира инесса инзиля инна иннокентий инсаф иоанн иосиф ира ираида ирек ирик ирина ирма ирсана '
            . 'иршат иса исаак искандер ислам ислям исмагил исмаил исраил исрапил исса исхак ия кабир кадир кадрия '
            . 'казбек казим казимир калерия калимат камал камила камилла камиль канат кантемир капитолина капитон '
            . 'карен карим карима карина каринэ карл каролина карп касим касым катя каусария кафия каюм кемран '
            . 'керим ким кира кирилл кистаман клавдий клавдия клара клим климентий коля кондрат кондратий '
            . 'константин корней костя кристиан кристина ксения кузьма кумсият курбан лаврентий лада лазарь лайла '
            . 'лана ландыш лара ларион лариса латифа лаура лев леван левон лейля лейсан леля лена ленар ленара '
            . 'лениза лео леон леонард леонид леонора леонтий леся лёша лея лиана лидия лиза лика лили лилиана '
            . 'лилит лилия лина линар линара линда лира лия лола лолита лора луиза лука лукерья лукьян любава '
            . 'любовь люда людвиг людмила люция ляйля ляйсан ляна мавиле магдалина магинур магомед магомедрасул '
            . 'магсум мадина мажит маина майрбек майсара майя макар макарий макка максалина максим максимилиан '
            . 'максут маланья малик малика маликат мальвина мамед манефа мансур маня марат маргарита марем марет '
            . 'маржан маржанат марзия марзият мари мариам мариана марианна марика марина марита мария мариям мариян '
            . 'марият марк маркел марс марсель марта мартин мартын маруся марфа марха мархаба марьям марьяна матвей '
            . 'матрёна матрона махач махмуд маша мая медина мелания мелек мелисса мерген мефодий мидхат микаил '
            . 'микаэль мила милада милан милана милания миланья милена милица милослава миляуша мина минзаля '
            . 'минзиля минзифа минигуль миннулла миннур минслу минсылу мира миран мирас мираслава мирза мирон '
            . 'мирослав мирослава мирра митрофан михаил михей миша мишель мия мовсар модест моисей моника мстислав '
            . 'мударис муза муминат мунир мунира мурад мурадин мурат муртазали муршида муса муслим муслима муслимат '
            . 'мусса мустафа мухадин мухаммад мухаммед мухтар муъминат наби нагима надежда надир надия надя нажия '
            . 'нажмудин назар назгуль назиля назим назир назира назифа назия наида наиль наиля наима наина наира '
            . 'найля нана написат наргиз наргиза нарек нариман насим насима настя наталия наталья натан наташа наум '
            . 'нафис нафиса начын нелла нелли нелля неля неонила нестор низами ника никандр никита никифор никола '
            . 'николай николь никон нил нила нина нинель нино нияз нонна нур нурания нургали нурзия нуриман '
            . 'нурислам нурия нурият нурлан нурмагомед нурсултан нурулла нэля нюра оксана октябрина олег олеся '
            . 'оливия олимпиада ольга оля омар орест орлан орхан осип оскар осман остап отто очир оюна павел павла '
            . 'панкрат пантелей пантелеймон параскева патимат паулина паша пелагея пётр петра петя платон поликарп '
            . 'полина поля порфирий потап прасковья прокопий прокофий прохор рабадан раббия рабига рабия рабият '
            . 'равиль равиля равия рагим рада радель раджаб радий радик радим радима радион радис радислав радиф '
            . 'радмила радмир разалия разиль разиля разина разиф разия разият раида раиль раиля раиса раисат раиф '
            . 'райля райса райхан райхана ралина ралиф ралия рамазан рамзан рамзиль рамзия рамиз рамиль рамиля '
            . 'рамин рамина рамир рамис ранель раниль ранис рания ранэль расиль расиля расим расима расих расул '
            . 'расуль ратмир рауза рауль рауф рауфа раушан раушания рафаил рафаиль рафаэль рафига рафида рафиль '
            . 'рафис рафия рафкат рахиль рахиля рахим рахима рахман рашид рашида раяз раян раяна регина резеда рена '
            . 'реналь ренат рената риана рианна рида риза ризван рим римма риназ риналь ринат рината риф рифат '
            . 'рифкат рифхат ричард ришат роберт родион роза розалина розалия роксана ролан роман ростислав рубен '
            . 'рудольф рузалия рузаль рузанна рузиль рузиля рукия рукият румия русалина руслан руслана рустам '
            . 'рустем рустэм руфат руфия рушан рушания саад сабина сабир сабира сабит сабият сабрина савва савелий '
            . 'сагид сагида сагит садия сажида саид саида сайма сайфулла сайфуллах сайхан сакина сакинат салават '
            . 'саламбек салах салим салима салимат салих салиха салихат салия салман салтанат сальма самат самвел '
            . 'самигулла самина самир самира самия самсон самуил санал сания саният сапият сара саргылана сардана '
            . 'сария саркис сармат сарра сарюна сауле сафа сафие сафина сафиулла сафия сафият сафура сацита саша '
            . 'саян саяна света светлана светослав святослав севастьян севда севиль седа селим селима семён серафим '
            . 'серафима сервер сергей серёжа серик сидор сидрат сима симон снежана соломон солтан сослан софия '
            . 'софья спиридон сталина станислав станислава стелла стёпа степан степанида стефан стефанида стефания '
            . 'сулейман сулим султан сумайя сумая сурен сусанна суфия сэсэгма сюзанна тагзима тагир таир таиса '
            . 'таисия таймураз талгат талия тамара тамерлан тамила тамир танзила танзиля тансылу таня тарас таскира '
            . 'таслима татьяна тахир тахмина теймур тельман тёма темир темирлан темур теодор теона тереза терентий '
            . 'тигран тимерлан тимерхан тимофей тимур тихон трифон трофим тумэн турпал туяна увайс улита ульфат '
            . 'ульяна умар умукусум урал усман устин устинья фагим фадей фазыл фаиз фаиль фаиля фаина файзрахман '
            . 'файзулла файруза факия фанзиль фанзиля фаниль фанис фаниса фания фануза фарзана фарид фарида фариза '
            . 'фарит фархад фархат фатима фатих фатиха фаузия фая фаяз феврония февронья фёдор федора федосья федот '
            . 'фекла феликс феня феодор феодора феодосий феодосия феоктист феоктиста фериде фидаиль фидан фидания '
            . 'филимон филипп филюс фина фирая фирдаус фируза флора флорида флюза флюр флюра фома франц фрида '
            . 'фридрих фрол фуат хабиб хабибулла хабир хава хаджимурад хадиджа хадижа хадижат хадис хадича хадия '
            . 'хайдар хайрулла хаким халид халида халил халиль халим халима халимат халиса халит хамдия хамза '
            . 'хамзат хамид хамида хамидулла хамис хамит хана ханиф ханифа хания харис харитина харитон хасан '
            . 'хатима хатимат хатира хафиз хеда хеди хетаг хизир хизри христина христофор хусейн хусен цырен чермен '
            . 'чингиз чингис чодураа чулпан шавкат шакир шамиль шамсият шамсудин шамхан шарип шахбан шукрона шура '
            . 'эвальд эвелина эдвард эдгар эдем эдуард элеонора элиза элина элита элиф элла эллада эльбрус эльвин '
            . 'эльвина эльвир эльвира эльдар эльза эльман эльмар эльмир эльмира эльнар эльнара эльнур эмили эмилия '
            . 'эмиль эмин эмина эмине эмир эмма энвер эндже энже эра эрвин эрдэм эржена эрик эрика эрна эрнест '
            . 'эрнст эртине эсет эсмира ювеналий юлай юлдуз юлиан юлиана юлианна юлий юлия юнир юнус юра юрий юсиф '
            . 'юстина юсуп юсуф ядвига язиля якоб яков якуб ямиля ян яна янина янис яромир ярослав ярослава '
            . 'ярославна ясин ясмина яха яхья';
        $set = [];
        foreach (preg_split('/\s+/u', $raw) as $n) {
            if ($n === '') {
                continue;
            }
            $set[str_replace('ё', 'е', $n)] = ru_ucfirst($n);
        }
    }
    return $set;
}

/** Возвращает имя с заглавной буквы или пустую строку, если имени нет в списке. */
function name_lookup(string $name): string
{
    $key   = str_replace('ё', 'е', ru_lower(trim((string) preg_replace('/\s+/u', ' ', $name))));
    $names = ru_names();
    return isset($names[$key]) ? $names[$key] : '';
}

/** Корни нецензурных слов. */
function has_profanity(string $text): bool
{
    static $stems = ['хуй', 'хуя', 'хую', 'хуе', 'пизд', 'бляд', 'блят', 'бля', 'заеб', 'наеб', 'уеб',
        'выеб', 'отъеб', 'разъеб', 'ебал', 'ебан', 'ебуч', 'ебок', 'манда', 'шлюх', 'пидор', 'пидар', 'дроч',
        'залуп', 'мудак', 'мудил', 'гондон', 'срак', 'сучк', 'сучь'];
    $s = ru_lower(str_replace('ё', 'е', $text));
    $s = (string) preg_replace('/[^a-zа-я]/u', '', $s);
    foreach ($stems as $w) {
        if (strpos($s, $w) !== false) {
            return true;
        }
    }
    return false;
}

/** Точка внутри границы России (data/country.json); если файла нет — не блокируем.
 *  Контуры упрощены (~2 км), поэтому у берега допускается погрешность
 *  около 2 км. Чукотка за 180-м меридианом хранится со сдвигом +360°. */
function country_contains(float $lon, float $lat): bool
{
    static $rings = null, $bb = null;
    if ($rings === null) {
        $rings = [];
        $bb    = [180.0, 90.0, -180.0, -90.0];
        $file  = dirname(__DIR__) . '/data/country.json';
        if (!is_file($file)) {
            $file = dirname(__DIR__) . '/data/region.json';
        }
        if (is_file($file)) {
            $raw   = @file_get_contents($file);
            $geo   = is_string($raw) ? json_decode($raw, true) : null;
            $polys = [];
            if (is_array($geo) && isset($geo['coordinates'])) {
                $polys = (isset($geo['type']) && $geo['type'] === 'Polygon')
                    ? [$geo['coordinates']]
                    : $geo['coordinates'];
            }
            foreach ($polys as $poly) {
                if (!is_array($poly)) {
                    continue;
                }
                foreach ($poly as $ring) {
                    if (!is_array($ring) || count($ring) < 3) {
                        continue;
                    }
                    $rings[] = $ring;
                    foreach ($ring as $p) {
                        $x = (float) $p[0];
                        $y = (float) $p[1];
                        if ($x < $bb[0]) { $bb[0] = $x; }
                        if ($y < $bb[1]) { $bb[1] = $y; }
                        if ($x > $bb[2]) { $bb[2] = $x; }
                        if ($y > $bb[3]) { $bb[3] = $y; }
                    }
                }
            }
        }
    }
    if (!$rings) {
        return true;
    }

    $test = static function (float $x, float $y) use ($rings): bool {
        $inside = false;
        foreach ($rings as $ring) {
            $n = count($ring);
            for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
                $xi = (float) $ring[$i][0];
                $yi = (float) $ring[$i][1];
                $xj = (float) $ring[$j][0];
                $yj = (float) $ring[$j][1];
                if ((($yi > $y) !== ($yj > $y))
                    && ($x < ($xj - $xi) * ($y - $yi) / ($yj - $yi) + $xi)) {
                    $inside = !$inside;
                }
            }
        }
        return $inside;
    };

    if ($lat < $bb[1] - 0.05 || $lat > $bb[3] + 0.05) {
        return false;
    }
    $candidates = [$lon];
    if ($lon < 0) {
        $candidates[] = $lon + 360.0;
    }

    foreach ($candidates as $x) {
        if ($x < $bb[0] - 0.05 || $x > $bb[2] + 0.05) {
            continue;
        }
        if ($test($x, $lat)) {
            return true;
        }
    }
    /* Упрощённая граница может «срезать» пару километров у берега. */
    foreach ([[0.02, 0.0], [-0.02, 0.0], [0.0, 0.02], [0.0, -0.02]] as $d) {
        foreach ($candidates as $x) {
            if ($test($x + $d[0], $lat + $d[1])) {
                return true;
            }
        }
    }
    return false;
}

/* ── район позывного (серия = цифра + первая буква после неё) ─────────── */

/** Ключ серии: R4HMR → 4H, RA3XXX → 3X, R4HXX → 4H, R4HMR/P → 4K. */
function call_area_key(string $callsign): string
{
    $base = callsign_base($callsign);
    $n    = strlen($base);
    for ($i = 0; $i < $n - 1; $i++) {
        if ($base[$i] >= '0' && $base[$i] <= '9') {
            $next = $base[$i + 1];
            return ($next >= 'A' && $next <= 'Z') ? $base[$i] . $next : '';
        }
    }
    return '';
}

/** Субъект РФ по ключу серии (data/call-areas.json); null — серия неизвестна. */
function call_area_region(string $key): ?array
{
    static $data = null;
    if ($data === null) {
        $data = ['keys' => [], 'anywhere' => []];
        $file = dirname(__DIR__) . '/data/call-areas.json';
        if (is_file($file)) {
            $raw  = @file_get_contents($file);
            $json = is_string($raw) ? json_decode($raw, true) : null;
            if (is_array($json)) {
                $regions = isset($json['regions']) && is_array($json['regions']) ? $json['regions'] : [];
                foreach ($regions as $region) {
                    if (!is_array($region) || !isset($region['prefixes']) || !is_array($region['prefixes'])) {
                        continue;
                    }
                    foreach ($region['prefixes'] as $prefix) {
                        $data['keys'][strtoupper((string) $prefix)] = $region;
                    }
                }
                if (isset($json['anywhere']) && is_array($json['anywhere'])) {
                    foreach ($json['anywhere'] as $prefix) {
                        $data['anywhere'][strtoupper((string) $prefix)] = true;
                    }
                }
            }
        }
    }
    if (isset($data['keys'][$key])) {
        return $data['keys'][$key];
    }
    if (isset($data['anywhere'][$key])) {
        return ['name' => '', 'rings' => []];
    }
    return null;
}

/** Точка внутри набора колец субъекта (учёт дыр и перехода через 180°). */
function call_area_contains(array $region, float $lon, float $lat): bool
{
    $rings = isset($region['rings']) && is_array($region['rings']) ? $region['rings'] : [];
    if (!$rings) {
        return true; // полигона нет (новые субъекты) — ограничиваемся проверкой «в РФ»
    }

    $candidates = [$lon];
    if ($lon < 0) {
        $candidates[] = $lon + 360.0;
    }
    if (isset($region['bbox']) && is_array($region['bbox']) && count($region['bbox']) === 4) {
        $bb   = $region['bbox'];
        $keep = [];
        foreach ($candidates as $x) {
            if ($x >= (float) $bb[0] - 0.06 && $x <= (float) $bb[2] + 0.06
                && $lat >= (float) $bb[1] - 0.06 && $lat <= (float) $bb[3] + 0.06) {
                $keep[] = $x;
            }
        }
        if (!$keep) {
            return false;
        }
        $candidates = $keep;
    }

    $test = static function (float $x, float $y) use ($rings): bool {
        $inside = false;
        foreach ($rings as $ring) {
            if (!is_array($ring)) {
                continue;
            }
            $n = count($ring);
            for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
                $xi = (float) $ring[$i][0];
                $yi = (float) $ring[$i][1];
                $xj = (float) $ring[$j][0];
                $yj = (float) $ring[$j][1];
                if ((($yi > $y) !== ($yj > $y))
                    && ($x < ($xj - $xi) * ($y - $yi) / ($yj - $yi) + $xi)) {
                    $inside = !$inside;
                }
            }
        }
        return $inside;
    };

    foreach ($candidates as $x) {
        if ($test($x, $lat)) {
            return true;
        }
    }
    /* Упрощённая граница может «срезать» пару километров у края субъекта. */
    foreach ([[0.03, 0.0], [-0.03, 0.0], [0.0, 0.03], [0.0, -0.03]] as $d) {
        foreach ($candidates as $x) {
            if ($test($x + $d[0], $lat + $d[1])) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Проверяет, что точка лежит в субъекте РФ, закреплённом за серией позывного.
 * null — всё в порядке; иначе описание ошибки для JSON-ответа.
 *
 * Сейчас проверка отключена (вызов в обработчике POST заменён на $areaError = null),
 * функция оставлена для справки и на случай возврата ограничения.
 */
function call_area_error(string $callsign, float $lon, float $lat, array $knownMarkers): ?array
{
    $key = call_area_key($callsign);
    if ($key === '') {
        return ['error' => 'unknown call area'];
    }
    $region = call_area_region($key);
    if ($region === null) {
        /* Редкие и специальные серии: разрешаем только позывным, уже известным сайту. */
        $base = callsign_base($callsign);
        foreach ($knownMarkers as $m) {
            if (isset($m['name']) && callsign_base((string) $m['name']) === $base) {
                return null;
            }
        }
        return ['error' => 'unknown call area'];
    }
    if (!call_area_contains($region, $lon, $lat)) {
        return ['error' => 'outside call area', 'region' => (string) $region['name']];
    }
    return null;
}

function read_markers(string $file): array
{
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    // Блокнот и некоторые редакторы добавляют BOM — JSON его не допускает
    if (strncmp($raw, "\xEF\xBB\xBF", 3) === 0) {
        $raw = substr($raw, 3);
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return [];
    }

    $out = [];
    foreach ($data as $m) {
        if (!is_array($m)) {
            continue;
        }
        $name = isset($m['name']) && is_string($m['name']) ? trim($m['name']) : '';
        if ($name === '') {
            continue;
        }
        /* Координаты в базе не хранятся: только QTH-локатор (QRA).
           Старые записи с lat/lon читаются ради точного пересчёта QRA. */
        $lat = null;
        $lon = null;
        if (isset($m['lat'], $m['lon']) && is_numeric($m['lat']) && is_numeric($m['lon'])) {
            $lat = (float) $m['lat'];
            $lon = (float) $m['lon'];
            if (!is_finite($lat) || !is_finite($lon)
                || $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
                $lat = null;
                $lon = null;
            }
        }
        $civ    = isset($m['civ']) && is_string($m['civ']) ? trim($m['civ']) : '';
        $loc    = isset($m['loc']) ? clean_loc($m['loc']) : '';
        /* Точность ограничена 6 знаками: 4-значный локатор расширяем до
           6-значного, всё более точное отбрасываем, а затем приводим
           точку к центру 6-значной ячейки. */
        if (strlen($loc) < 6) {
            if ($lat !== null) {
                $loc = maidenhead($lat, $lon, 3);
            } else {
                $cell = loc_center($loc);
                $loc  = $cell ? maidenhead($cell['lat'], $cell['lon'], 3) : '';
            }
        }
        if ($loc === '') {
            continue;
        }
        $loc = loc12(substr($loc, 0, 6));
        if ($loc === '') {
            continue;
        }
        $out[] = ['name' => $name, 'civ' => $civ, 'loc' => $loc];
    }
    return $out;
}

/** Читаемый JSON: по объекту на строку, кириллица без \uXXXX. */
function format_markers(array $markers): string
{
    if (!$markers) {
        return "[]\n";
    }
    $lines = [];
    foreach ($markers as $m) {
        $row = ['name' => (string) $m['name']];
        $civ = isset($m['civ']) ? trim((string) $m['civ']) : '';
        if ($civ !== '') {
            $row['civ'] = $civ;
        }
        $loc = isset($m['loc']) ? trim((string) $m['loc']) : '';
        if ($loc !== '') {
            $row['loc'] = $loc;
        }
        $line = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($line !== false) {
            $lines[] = '  ' . $line;
        }
    }
    if (!$lines) {
        return "[]\n";
    }
    return "[\n" . implode(",\n", $lines) . "\n]\n";
}

/** Атомарная запись: временный файл + rename (с запасным копированием). */
function save_markers(string $file, array $markers): void
{
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('cannot create data directory');
    }

    $json = format_markers($markers);
    $tmp  = $file . '.' . getmypid() . '.' . str_replace('.', '', uniqid('', true)) . '.tmp';

    $written = @file_put_contents($tmp, $json, LOCK_EX);
    if ($written !== strlen($json)) {
        @unlink($tmp);
        throw new RuntimeException('cannot write temporary file');
    }
    @chmod($tmp, 0664);

    if (!@rename($tmp, $file)) {
        if (!@copy($tmp, $file)) {
            @unlink($tmp);
            throw new RuntimeException('cannot replace markers file');
        }
        @unlink($tmp);
    }
}

/** Возвращает 0, если запрос разрешён, иначе — сколько секунд подождать. */
function rate_check(string $file, string $ip, int $minInterval, int $maxPerHour): int
{
    if ($minInterval <= 0 && $maxPerHour <= 0) {
        return 0;
    }

    $now  = time();
    $data = [];
    if (is_file($file)) {
        $raw = @file_get_contents($file);
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                $data = $decoded;
            }
        }
    }

    foreach ($data as $key => $entry) {
        if (!is_array($entry) || !isset($entry['t']) || ($now - (int) $entry['t']) > 3600) {
            unset($data[$key]);
        }
    }

    $key   = hash('sha256', $ip);
    $entry = (isset($data[$key]) && is_array($data[$key])) ? $data[$key] : [];
    $last  = isset($entry['t']) ? (int) $entry['t'] : 0;
    $count = isset($entry['n']) ? (int) $entry['n'] : 0;

    if ($minInterval > 0 && $last > 0 && ($now - $last) < $minInterval) {
        return $minInterval - ($now - $last);
    }
    if ($maxPerHour > 0 && $count >= $maxPerHour) {
        return max(1, 3600 - ($now - $last));
    }

    $data[$key] = ['t' => $now, 'n' => $count + 1];
    if (count($data) > 2000) {
        $data = array_slice($data, -1000, null, true);
    }
    @file_put_contents($file, json_encode($data), LOCK_EX);
    return 0;
}

/* ── маршрутизация ─────────────────────────────────────────────────────── */
$method = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string) $_SERVER['REQUEST_METHOD']) : 'GET';

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($method !== 'GET' && $method !== 'POST') {
    header('Allow: GET, POST, OPTIONS');
    send_json(405, ['error' => 'method not allowed']);
}

if ($method === 'POST' && $API_TOKEN !== '') {
    $sent = isset($_SERVER['HTTP_X_API_TOKEN']) ? (string) $_SERVER['HTTP_X_API_TOKEN'] : '';
    if ($sent === '' || !hash_equals($API_TOKEN, $sent)) {
        send_json(403, ['error' => 'forbidden']);
    }
}

if ($method === 'GET') {
    send_json(200, ['markers' => read_markers($MARKERS_FILE)]);
}

/* ── POST: добавить метку ──────────────────────────────────────────────── */
$raw = @file_get_contents('php://input');
if (!is_string($raw) || $raw === '') {
    send_json(400, ['error' => 'empty body']);
}
if (strlen($raw) > 8192) {
    send_json(413, ['error' => 'payload too large']);
}

$obj = json_decode($raw, true);
if (!is_array($obj)) {
    send_json(400, ['error' => 'bad json']);
}
$callsign = clean_callsign(isset($obj['name']) ? $obj['name'] : '');
if ($callsign === '') {
    send_json(400, ['error' => 'bad callsign']);
}

$civ = trim(clean_name(isset($obj['civ']) ? $obj['civ'] : '', $MAX_CIV, ''));
if ($civ !== '' && has_profanity($civ)) {
    send_json(400, ['error' => 'bad civilian']);
}

/* QTH-локатор (QRA) — единственная координата, которая хранится в базе.
   Пользовательская точность ограничена 6 знаками: всё, что точнее,
   отбрасывается, а точка приводится к центру 6-значной ячейки. */
$loc = isset($obj['loc']) ? substr(clean_loc($obj['loc']), 0, 6) : '';
/* 4-значный локатор расширяем до 6-значного, чтобы в базе всегда был
   центр 6-значной ячейки. */
if ($loc !== '' && strlen($loc) < 6) {
    $cell = loc_center($loc);
    $loc  = $cell ? maidenhead($cell['lat'], $cell['lon'], 3) : '';
}
$lat = null;
$lon = null;
/* Совместимость: старый клиент присылает lat/lon — из них получаем QRA. */
if (isset($obj['lat'], $obj['lon']) && is_numeric($obj['lat']) && is_numeric($obj['lon'])) {
    $la = (float) $obj['lat'];
    $lo = (float) $obj['lon'];
    if (is_finite($la) && is_finite($lo) && $la >= -90 && $la <= 90 && $lo >= -180 && $lo <= 180) {
        $lat = $la;
        $lon = $lo;
    }
}
if ($loc === '' && $lat !== null) {
    $loc = maidenhead($lat, $lon, 3);
}
if ($loc === '') {
    send_json(400, ['error' => 'bad locator']);
}
$loc    = loc12($loc);
$center = loc_center($loc);
if ($loc === '' || $center === null) {
    send_json(400, ['error' => 'bad locator']);
}
if (!country_contains($center['lon'], $center['lat'])) {
    send_json(400, ['error' => 'outside region']);
}
$ip   = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : 'unknown';

/* Блокировка на время «прочитать → добавить → записать». */
$dataDir = dirname($MARKERS_FILE);
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0775, true);
}
$lock   = @fopen($MARKERS_FILE . '.lock', 'c');
$locked = ($lock !== false) ? @flock($lock, LOCK_EX) : false;

$status  = 200;
$payload = [];
$retry   = 0;

$markers = read_markers($MARKERS_FILE);

/* Проверка принадлежности позывного субъекту РФ отключена:
   метку можно ставить в любой точке России. */
$areaError = null;

$dup = false;
foreach ($markers as $m) {
    if (callsign_base((string) $m['name']) === callsign_base($callsign)) {
        $dup = true;
        break;
    }
}

if ($areaError !== null) {
    $status  = 400;
    $payload = $areaError;
} elseif ($dup) {
    $status  = 409;
    $payload = ['error' => 'duplicate callsign'];
} elseif (count($markers) >= $MAX_MARKERS) {
    $status  = 429;
    $payload = ['error' => 'too many markers'];
} else {
    $retry = rate_check($RATE_FILE, $ip, $MIN_INTERVAL, $MAX_PER_HOUR);
    if ($retry > 0) {
        $status  = 429;
        $payload = ['error' => 'too many requests'];
    } else {
        $markers[] = ['name' => $callsign, 'civ' => $civ, 'loc' => $loc];
        try {
            save_markers($MARKERS_FILE, $markers);
            $payload = ['markers' => $markers];
        } catch (Throwable $e) {
            error_log('markers api: ' . $e->getMessage());
            $status  = 500;
            $payload = ['error' => 'cannot save markers'];
        }
    }
}

if ($lock !== false) {
    @flock($lock, LOCK_UN);
    @fclose($lock);
}

if ($retry > 0) {
    header('Retry-After: ' . $retry);
}
if ($status === 200) {
    header('X-Markers-Total: ' . count($markers));
}

send_json($status, $payload);
