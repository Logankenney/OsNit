/* OsNit lookups for the details cards: the airline behind an ICAO call-sign prefix and the flag state behind an AIS
   MMSI (its first three digits, the ITU Maritime Identification Digits). Short public reference lists, no network. */
(function (OS) {
  'use strict';
  var AIR = ('AAL American Airlines|ACA Air Canada|AFR Air France|AIC Air India|AMX Aeromexico|ANA All Nippon Airways|ASA Alaska Airlines|AUA Austrian|' +
    'AVA Avianca|AZA ITA Airways|BAW British Airways|BEL Brussels Airlines|CAL China Airlines|CCA Air China|CES China Eastern|CPA Cathay Pacific|' +
    'CSN China Southern|DAL Delta Air Lines|DLH Lufthansa|EIN Aer Lingus|EJU easyJet Europe|EZY easyJet|ETD Etihad|ETH Ethiopian|EVA EVA Air|' +
    'EWG Eurowings|FDX FedEx|FIN Finnair|FFT Frontier|GTI Atlas Air|IBE Iberia|ICE Icelandair|JAL Japan Airlines|JBU JetBlue|JST Jetstar|' +
    'KAL Korean Air|KLM KLM|LOT LOT Polish|MAS Malaysia Airlines|NAX Norwegian|NKS Spirit|NOZ Norwegian|QFA Qantas|QTR Qatar Airways|' +
    'RYR Ryanair|RZO SATA|SAS SAS|SIA Singapore Airlines|SKW SkyWest|SWA Southwest|SWR Swiss|TAP TAP Air Portugal|THA Thai Airways|' +
    'THY Turkish Airlines|UAE Emirates|UAL United Airlines|UPS UPS Airlines|VIR Virgin Atlantic|VLG Vueling|VOZ Virgin Australia|WJA WestJet|' +
    'WZZ Wizz Air|ENY Envoy|RPA Republic|EDV Endeavor|JIA PSA Airlines|PDT Piedmont|ASH Mesa|GJS GoJet|CMP Copa|LAN LATAM|TAM LATAM Brasil|' +
    'GLO Gol|AZU Azul|SVA Saudia|MSR EgyptAir|RAM Royal Air Maroc|KQA Kenya Airways|SAA South African|PAL Philippine Airlines|GIA Garuda|' +
    'VJC VietJet|HVN Vietnam Airlines|IGO IndiGo|AXB Air India Express|CXA Xiamen Airlines|CHH Hainan Airlines|CSZ Shenzhen Airlines|' +
    'BOX AeroLogic|CLX Cargolux|ABW AirBridgeCargo|PGT Pegasus|SXS SunExpress|TRA Transavia|TVF Transavia France|CFG Condor|TOM TUI|' +
    'BCS DHL (EAT)|DHK DHL Air|NJE NetJets Europe|EJA NetJets|RCH US Air Force (Reach)|AEA Air Europa|LGL Luxair|BTI airBaltic|' +
    'ROT TAROM|CTN Croatia Airlines|AEE Aegean|ELY El Al|UZB Uzbekistan Airways|AFL Aeroflot|SVR Ural Airlines|KZR Air Astana').split('|');
  var AIRLINE = {}; AIR.forEach(function (x) { AIRLINE[x.slice(0, 3)] = x.slice(4); });
  // A call sign of three letters then a flight number (BAW123, DLH4AB) names an airline; anything else is usually a registration.
  OS.airline = function (cs) { var m = /^([A-Z]{3})(\d[0-9A-Z]*)$/.exec(String(cs || '').trim().toUpperCase()); return m ? { code: m[1], name: AIRLINE[m[1]] || '', flight: m[2] } : null; };

  var MID = ('201 Albania|203 Austria|205 Belgium|206 Belarus|207 Bulgaria|209 Cyprus|210 Cyprus|211 Germany|212 Cyprus|215 Malta|218 Germany|' +
    '219 Denmark|220 Denmark|224 Spain|225 Spain|226 France|227 France|228 France|229 Malta|230 Finland|231 Faroe Islands|232 United Kingdom|' +
    '233 United Kingdom|234 United Kingdom|235 United Kingdom|236 Gibraltar|237 Greece|238 Croatia|239 Greece|240 Greece|241 Greece|244 Netherlands|' +
    '245 Netherlands|246 Netherlands|247 Italy|248 Malta|249 Malta|250 Ireland|251 Iceland|253 Luxembourg|254 Monaco|255 Portugal (Madeira)|' +
    '256 Malta|257 Norway|258 Norway|259 Norway|261 Poland|263 Portugal|264 Romania|265 Sweden|266 Sweden|267 Slovakia|268 San Marino|' +
    '269 Switzerland|270 Czechia|271 Turkey|272 Ukraine|273 Russia|275 Latvia|276 Estonia|277 Lithuania|278 Slovenia|279 Serbia|' +
    '304 Antigua and Barbuda|305 Antigua and Barbuda|308 Bahamas|309 Bahamas|310 Bermuda|311 Bahamas|316 Canada|319 Cayman Islands|' +
    '338 United States|341 Saint Kitts and Nevis|351 Panama|352 Panama|353 Panama|354 Panama|355 Panama|356 Panama|357 Panama|' +
    '366 United States|367 United States|368 United States|369 United States|370 Panama|371 Panama|372 Panama|373 Panama|374 Panama|' +
    '375 Saint Vincent and the Grenadines|376 Saint Vincent and the Grenadines|377 Saint Vincent and the Grenadines|412 China|413 China|414 China|' +
    '416 Taiwan|419 India|422 Iran|431 Japan|432 Japan|440 South Korea|441 South Korea|463 Pakistan|477 Hong Kong|503 Australia|512 New Zealand|' +
    '525 Indonesia|533 Malaysia|538 Marshall Islands|548 Philippines|563 Singapore|564 Singapore|565 Singapore|566 Singapore|567 Thailand|574 Vietnam|' +
    '577 Vanuatu|620 Comoros|636 Liberia|637 Liberia|657 Nigeria|667 Sierra Leone|671 Togo|710 Brazil|725 Chile|' +
    '730 Colombia|735 Ecuador|760 Peru|770 Uruguay|775 Venezuela').split('|');
  var FLAG = {}; MID.forEach(function (x) { FLAG[x.slice(0, 3)] = x.slice(4); });
  // MMSIs of ships start with the MID; 98, 99 and 111 prefixes are craft, aids to navigation and SAR aircraft.
  OS.flagOf = function (mmsi) { var s = String(mmsi || ''); if (s.length !== 9) return ''; if (/^111/.test(s)) return FLAG[s.slice(3, 6)] || ''; if (/^(98|99)/.test(s)) return FLAG[s.slice(2, 5)] || ''; return FLAG[s.slice(0, 3)] || ''; };
})(window.OS);
