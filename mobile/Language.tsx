import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import * as SecureStore from 'expo-secure-store';

export const languages={en:'English',si:'සිංහල',ta:'தமிழ்'} as const;
type Language=keyof typeof languages;
const messages={
 promo:['Promo code','ප්‍රවර්ධන කේතය','விளம்பரக் குறியீடு'],
 originalFare:['Original fare','මුල් ගාස්තුව','அசல் கட்டணம்'],
 discount:['Discount','වට්ටම','தள்ளுபடி'],
 applyPromo:['Apply code','කේතය යොදන්න','குறியீட்டைப் பயன்படுத்தவும்'],
 removePromo:['Remove discount','වට්ටම ඉවත් කරන්න','தள்ளுபடியை அகற்றவும்'],
 referrals:['Referral rewards','යොමු කිරීමේ ත්‍යාග','பரிந்துரை வெகுமதிகள்'],
 referralCode:['Referral code','යොමු කිරීමේ කේතය','பரிந்துரைக் குறியீடு'],
 platformCredit:['Platform-funded discounts','Yamu විසින් ගෙවන වට්ටම්','Yamu நிதியளிக்கும் தள்ளுபடிகள்'],
 platformOwes:['Platform owes driver','Yamu රියදුරාට ගෙවිය යුතු මුදල','Yamu ஓட்டுநருக்குச் செலுத்த வேண்டியது'],

 book:["Book taxi", "ටැක්සිය වෙන්කරන්න", "டாக்ஸி பதிவு செய்யுங்கள்"],
 bookLater:["Book for later", "පසුවට වෙන්කරන්න", "பின்னர் முன்பதிவு செய்யுங்கள்"],
 cancelRide:["Cancel ride", "ගමන අවලංගු කරන්න", "பயணத்தை ரத்து செய்யுங்கள்"],
 startRide:["Start ride", "ගමන අරඹන්න", "பயணத்தைத் தொடங்குங்கள்"],
 arrival:["I have arrived", "මම පැමිණියා", "நான் வந்துவிட்டேன்"],
 online:["Go online", "සබැඳි වන්න", "இணையுங்கள்"],
 offline:["Go offline", "සබැඳියෙන් ඉවත් වන්න", "இணைப்பிலிருந்து விலகுங்கள்"],
 saveError:["Could not save language.", "භාෂාව සුරැකීමට නොහැකි විය.", "மொழியைச் சேமிக்க முடியவில்லை."],
 alerts:["Ride alerts", "ගමන් දැනුම්දීම්", "பயண அறிவிப்புகள்"],
 enableAlerts:["Enable ride alerts", "ගමන් දැනුම්දීම් සක්‍රිය කරන්න", "பயண அறிவிப்புகளை இயக்கவும்"],
 disableAlerts:["Ride alerts on · Turn off", "ගමන් දැනුම්දීම් සක්‍රියයි · අක්‍රිය කරන්න", "அறிவிப்புகள் இயக்கத்தில் · அணைக்கவும்"],
 updatingAlerts:["Updating alerts…", "දැනුම්දීම් යාවත්කාලීන කරමින්…", "அறிவிப்புகள் புதுப்பிக்கப்படுகின்றன…"],
 allowAlerts:["Allow ride alerts in Settings", "සැකසුම් තුළ දැනුම්දීම්වලට ඉඩ දෙන්න", "அமைப்புகளில் பயண அறிவிப்புகளை அனுமதிக்கவும்"],
 alertError:["Ride alerts unavailable · Retry", "දැනුම්දීම් ලබාගත නොහැක · නැවත උත්සාහ කරන්න", "அறிவிப்புகள் கிடைக்கவில்லை · மீண்டும் முயலவும்"],
 pickup:["Pick up", "නංවා ගැනීම", "ஏற்றும் இடம்"],
 dropoff:["Going to", "ගමනාන්තය", "செல்லும் இடம்"],
 pickupPin:["Pickup pin", "නංවා ගැනීමේ සලකුණ", "ஏற்றும் இடக் குறி"],
 destinationPin:["Destination pin", "ගමනාන්ත සලකුණ", "இறங்கும் இடக் குறி"],
 currentLocation:["Current location", "වත්මන් ස්ථානය", "தற்போதைய இருப்பிடம்"],
 trip:["Your trip", "ඔබේ ගමන", "உங்கள் பயணம்"],
 cash:["Cash", "මුදල්", "ரொக்கம்"],
 cashReceived:["Cash received", "මුදල් ලැබුණා", "ரொக்கம் பெறப்பட்டது"],
 cashAtDropoff:["Cash at drop-off", "ගමනාන්තයේදී මුදලින් ගෙවන්න", "இறங்கும்போது ரொக்கமாகச் செலுத்துங்கள்"],
 receipt:["Receipt", "රිසිට්පත", "ரசீது"],
 passenger:["Passenger name", "මගියාගේ නම", "பயணியின் பெயர்"],
 guest:["Guest passenger", "අමුත්තා", "விருந்தினர் பயணி"],
 activeRides:["Active rides", "සක්‍රිය ගමන්", "நடப்புப் பயணங்கள்"],
 myRide:["My ride", "මගේ ගමන", "எனது பயணம்"],
 anotherPassenger:["Book another passenger", "තවත් මගියෙකු සඳහා වෙන්කරන්න", "மற்றொரு பயணிக்குப் பதிவு செய்யுங்கள்"],
 anotherRide:["Book another ride", "තවත් ගමනක් වෙන්කරන්න", "மற்றொரு பயணத்தைப் பதிவு செய்யுங்கள்"],
 bookGuest:["Book for someone else", "වෙනත් අයෙකු සඳහා වෙන්කරන්න", "வேறொருவருக்காகப் பதிவு செய்யுங்கள்"],
 bookSelf:["Switch to booking for myself", "මා සඳහා වෙන් කිරීමට මාරු වන්න", "எனக்காகப் பதிவு செய்ய மாற்றுங்கள்"],
 accept:["Accept ride", "ගමන පිළිගන්න", "பயணத்தை ஏற்கவும்"],
 decline:["Decline", "ප්‍රතික්ෂේප කරන්න", "நிராகரிக்கவும்"],
 newOffer:["New ride", "නව ගමනක්", "புதிய பயணம்"],
 waiting:["Pickup waiting", "නංවා ගැනීමට රැඳී සිටීම", "ஏற்றுமிடக் காத்திருப்பு"],
 waitCharge:["Waiting charge so far", "දැනට රැඳී සිටීමේ ගාස්තුව", "இதுவரையிலான காத்திருப்புக் கட்டணம்"],
 waitIncluded:["Waiting charge included", "රැඳී සිටීමේ ගාස්තුව ඇතුළත්", "காத்திருப்புக் கட்டணம் சேர்க்கப்பட்டுள்ளது"],
 cancellationFee:["Cancellation fee assessed", "අවලංගු කිරීමේ ගාස්තුව නියම කර ඇත", "ரத்துக் கட்டணம் விதிக்கப்பட்டது"],
 uncollected:["Uncollected", "අය කර නැත", "வசூலிக்கப்படவில்லை"],
 noShow:["Passenger no-show", "මගියා පැමිණ නැත", "பயணி வரவில்லை"],
 keepWaiting:["Keep waiting", "තවදුරටත් රැඳී සිටින්න", "தொடர்ந்து காத்திருக்கவும்"],
 confirmNoShow:["Confirm no-show", "මගියා නොපැමිණි බව තහවුරු කරන්න", "பயணி வரவில்லை என்பதை உறுதிசெய்க"],
 askPin:["Ask for the PIN", "PIN අංකය ඉල්ලන්න", "PIN எண்ணைக் கேளுங்கள்"],
 pickupCode:["Pickup PIN", "නංවා ගැනීමේ PIN අංකය", "ஏற்றுமிட PIN எண்"],
 invalidPin:["Check the pickup PIN and try again.", "PIN අංකය පරීක්ෂා කර නැවත උත්සාහ කරන්න.", "PIN எண்ணைச் சரிபார்த்து மீண்டும் முயலவும்."],
 refreshTrip:["Refresh the ride before continuing.", "ඉදිරියට යාමට පෙර ගමන යාවත්කාලීන කරන්න.", "தொடரும் முன் பயணத்தைப் புதுப்பிக்கவும்."],
 badInput:["Check the details and try again.", "විස්තර පරීක්ෂා කර නැවත උත්සාහ කරන්න.", "விவரங்களைச் சரிபார்த்து மீண்டும் முயலவும்."],
 notFound:["This item is no longer available.", "මෙය තවදුරටත් ලබාගත නොහැක.", "இது இனி கிடைக்காது."],
 connection:["Could not reach the service. Try again.", "සේවාවට සම්බන්ධ වීමට නොහැකි විය. නැවත උත්සාහ කරන්න.", "சேவையுடன் இணைக்க முடியவில்லை. மீண்டும் முயலவும்."],
 failed:["Could not complete this action. Try again.", "ක්‍රියාව සම්පූර්ණ කිරීමට නොහැකි විය. නැවත උත්සාහ කරන්න.", "இந்தச் செயலை முடிக்க முடியவில்லை. மீண்டும் முயலவும்."],
 authError:["Please sign in again.", "කරුණාකර නැවත පිවිසෙන්න.", "மீண்டும் உள்நுழையவும்."],
 stale:["Connection lost. Showing the last ride update.", "සම්බන්ධතාව නැතිවිය. අවසන් ගමන් යාවත්කාලීනය පෙන්වයි.", "இணைப்பு துண்டிக்கப்பட்டது. கடைசிப் பயணத் தகவல் காட்டப்படுகிறது."],
 minuteRate:["{free} min free · {rate} per additional minute", "මිනිත්තු {free}ක් නොමිලේ · අමතර මිනිත්තුවකට {rate}", "{free} நிமிடங்கள் இலவசம் · கூடுதல் நிமிடத்திற்கு {rate}"],
 waitingCap:["Charges capped at {limit} min. No-show fee {fee}.", "ගාස්තුව මිනිත්තු {limit}කට සීමා වේ. මගියා නොපැමිණීමේ ගාස්තුව {fee}.", "கட்டணம் {limit} நிமிடங்கள் வரை. பயணி வராததற்கான கட்டணம் {fee}."],
 choosePickup:["Choose pickup", "නංවා ගැනීමේ ස්ථානය තෝරන්න", "ஏற்றும் இடத்தைத் தேர்ந்தெடுங்கள்"],
 destination:["Destination", "ගමනාන්තය", "இறங்கும் இடம்"],
 chooseDestination:["Choose destination", "ගමනාන්තය තෝරන්න", "இறங்கும் இடத்தைத் தேர்ந்தெடுங்கள்"],
 useLocation:["Use current location", "වත්මන් ස්ථානය භාවිත කරන්න", "தற்போதைய இருப்பிடத்தைப் பயன்படுத்தவும்"],
 locating:["Finding your location…", "ඔබේ ස්ථානය සොයමින්…", "உங்கள் இருப்பிடத்தைக் கண்டறிகிறோம்…"],
 nearby:["Nearby suggestions", "අවට ස්ථාන යෝජනා", "அருகிலுள்ள இடப் பரிந்துரைகள்"],
 saved:["Saved & recent places", "සුරැකි සහ මෑත ස්ථාන", "சேமித்த மற்றும் சமீபத்திய இடங்கள்"],
 chooseMap:["Choose on map", "සිතියමෙන් තෝරන්න", "வரைபடத்தில் தேர்ந்தெடுங்கள்"],
 selectedMap:["Selected on map", "සිතියමෙන් තෝරා ඇත", "வரைபடத்தில் தேர்ந்தெடுக்கப்பட்டது"],
 rideLocations:["Your ride locations", "ඔබේ ගමනේ ස්ථාන", "உங்கள் பயண இடங்கள்"],
 seePrice:["See price", "ගාස්තුව බලන්න", "கட்டணத்தைப் பாருங்கள்"],
 addStop:["Add stop", "නැවතුමක් එක් කරන්න", "நிறுத்தத்தைச் சேர்க்கவும்"],
 closeSearch:["Close search", "සෙවුම වසන්න", "தேடலை மூடுங்கள்"],
 outsideArea:["Choose a place inside the service area.", "සේවා ප්‍රදේශය තුළ ස්ථානයක් තෝරන්න.", "சேவைப் பகுதிக்குள் ஓர் இடத்தைத் தேர்ந்தெடுங்கள்."],
 gpsError:["Choose pickup on the map.", "නංවා ගැනීමේ ස්ථානය සිතියමෙන් තෝරන්න.", "ஏற்றும் இடத்தை வரைபடத்தில் தேர்ந்தெடுங்கள்."],
 cashConfirm:["Confirm cash", "මුදල් ලැබුණු බව තහවුරු කරන්න", "ரொக்கம் பெற்றதை உறுதிசெய்க"],
 finishRide:["Finish ride", "ගමන අවසන් කරන්න", "பயணத்தை முடிக்கவும்"],
 pinInstructions:["Enter the four numbers shown on the rider’s phone.", "මගියාගේ දුරකථනයේ පෙන්වන ඉලක්කම් හතර ඇතුළත් කරන්න.", "பயணியின் தொலைபேசியில் காட்டப்படும் நான்கு இலக்கங்களை உள்ளிடவும்."],
 navigatePickup:["Navigate to pickup", "නංවා ගැනීමේ ස්ථානයට මඟ පෙන්වන්න", "ஏற்றும் இடத்திற்கு வழிகாட்டவும்"],
 navigateStop:["Navigate to next stop", "ඊළඟ නැවතුමට මඟ පෙන්වන්න", "அடுத்த நிறுத்தத்திற்கு வழிகாட்டவும்"],
 showPin:["Vehicle matches · Show PIN", "වාහනය ගැළපේ · PIN පෙන්වන්න", "வாகனம் பொருந்துகிறது · PIN எண்ணைக் காட்டு"],
 hidePin:["Hide PIN", "PIN අංකය සඟවන්න", "PIN எண்ணை மறைக்கவும்"],
 keepRide:["Keep ride", "ගමන තබා ගන්න", "பயணத்தைத் தொடரவும்"],
 cancelQuestion:["Why are you cancelling?", "අවලංගු කරන්නේ ඇයි?", "ஏன் ரத்து செய்கிறீர்கள்?"],
 plansChanged:["Plans changed", "සැලසුම් වෙනස් විය", "திட்டங்கள் மாறின"],
 longWait:["Wait too long", "බොහෝ වේලාවක් බලා සිටියා", "அதிக நேரம் காத்திருந்தேன்"],
 wrongPickup:["Wrong pickup", "වැරදි නංවා ගැනීමේ ස්ථානය", "தவறான ஏற்றும் இடம்"],
 vehicleMismatch:["Vehicle mismatch", "වාහනය නොගැළපේ", "வாகனம் பொருந்தவில்லை"],
 other:["Other", "වෙනත්", "வேறு காரணம்"],
 noReceipt:["No cash receipt recorded.", "මුදල් රිසිට්පතක් සටහන් වී නැත.", "ரொக்க ரசீது பதிவாகவில்லை."],
 credentials:["Check your email and password.", "විද්‍යුත් තැපෑල සහ මුරපදය පරීක්ෂා කරන්න.", "மின்னஞ்சல் மற்றும் கடவுச்சொல்லைச் சரிபார்க்கவும்."],
 safety:["Safety & SOS", "ආරක්ෂාව සහ SOS", "பாதுகாப்பு மற்றும் SOS"],
 safetyCenter:["Safety center", "ආරක්ෂක මධ්‍යස්ථානය", "பாதுகாப்பு மையம்"],
 trustedContacts:["Trusted contacts", "විශ්වාසවන්ත සම්බන්ධතා", "நம்பகமான தொடர்புகள்"],
 contactName:["Contact name", "සම්බන්ධතාවේ නම", "தொடர்பு பெயர்"],
 closeSafety:["Close safety center", "ආරක්ෂක මධ්‍යස්ථානය වසන්න", "பாதுகாப்பு மையத்தை மூடுங்கள்"],
 alertDispatch:["Alert Yamu dispatch", "Yamu මෙහෙයුම් කණ්ඩායමට දැනුම් දෙන්න", "Yamu இயக்கக் குழுவுக்கு அறிவிக்கவும்"],
 emergencyHelp:["For immediate danger, contact emergency services directly. Yamu dispatch availability is subject to staffing.", "ක්ෂණික අනතුරකදී හදිසි සේවා අමතන්න. Yamu කණ්ඩායමේ සහාය කාර්ය මණ්ඩලය සිටින විට ලබාගත හැක.", "உடனடி ஆபத்தில் அவசர சேவைகளை நேரடியாக அழைக்கவும். பணியாளர்கள் இருக்கும்போது Yamu உதவி கிடைக்கும்."],
 police:["Police · 119", "පොලිසිය · 119", "காவல்துறை · 119"],
 ambulance:["Ambulance · 1990", "ගිලන් රථය · 1990", "அம்புலன்ஸ் · 1990"],
 dispatchAcknowledged:["Dispatch acknowledged", "මෙහෙයුම් කණ්ඩායම දැනුවත්", "இயக்கக் குழு பெற்றுக்கொண்டது"],
 sosRecorded:["SOS recorded · awaiting acknowledgment", "SOS සටහන් කර ඇත · තහවුරු කිරීම බලාපොරොත්තුවෙන්", "SOS பதிவானது · உறுதிப்படுத்தலுக்காகக் காத்திருக்கிறது"],
 tripSafety:["Trip safety", "ගමනේ ආරක්ෂාව", "பயணப் பாதுகாப்பு"],
 stopSharing:["Stop sharing", "බෙදාගැනීම නවත්වන්න", "பகிர்வதை நிறுத்தவும்"],
 shareDescription:["Share your live trip status and vehicle location with someone you trust. Anyone with the link can view it until it expires or you stop sharing.", "ගමනේ තත්ත්වය සහ වාහනයේ ස්ථානය විශ්වාසවන්ත කෙනෙකු සමඟ බෙදාගන්න. සබැඳිය කල් ඉකුත් වන තුරු හෝ බෙදාගැනීම නවත්වන තුරු එය ඇති අයට බැලිය හැක.", "பயண நிலை மற்றும் வாகன இருப்பிடத்தை நம்பகமான ஒருவருடன் பகிருங்கள். இணைப்பு காலாவதியாகும் வரை அல்லது பகிர்வை நிறுத்தும் வரை இணைப்புள்ளவர்கள் பார்க்கலாம்."],
 shareTrip:["Share trip", "ගමන බෙදාගන්න", "பயணத்தைப் பகிரவும்"],
 yourRides:["Your rides", "ඔබේ ගමන්", "உங்கள் பயணங்கள்"],
 noHistory:["No past rides yet.", "පෙර ගමන් තවම නැත.", "முந்தைய பயணங்கள் இன்னும் இல்லை."],
 loadingRides:["Loading rides…", "ගමන් පූරණය වෙමින්…", "பயணங்கள் ஏற்றப்படுகின்றன…"],
 retryHistory:["Retry loading rides", "ගමන් නැවත පූරණය කරන්න", "பயணங்களை மீண்டும் ஏற்றவும்"],
 earlierRides:["Earlier rides", "පෙර ගමන්", "முந்தைய பயணங்கள்"],
 reportProblem:["Report a problem", "ගැටලුවක් වාර්තා කරන්න", "சிக்கலைப் புகாரளிக்கவும்"],
 contactDispatch:["Contact dispatch", "මෙහෙයුම් කණ්ඩායම අමතන්න", "இயக்கக் குழுவைத் தொடர்புகொள்ளவும்"],
 cancelReport:["Cancel report", "වාර්තාව අවලංගු කරන්න", "புகாரை ரத்து செய்யவும்"],
 reportPlaceholder:["What happened? Leave out passwords and PINs.", "සිදු වූ දේ කියන්න. මුරපද හෝ PIN ඇතුළත් නොකරන්න.", "என்ன நடந்தது? கடவுச்சொற்களையும் PIN எண்களையும் குறிப்பிட வேண்டாம்."],
 rateDriver:["How was your driver?", "රියදුරුගේ සේවය කෙසේද?", "உங்கள் ஓட்டுநரின் சேவை எப்படி இருந்தது?"],
 optionalFeedback:["Optional feedback", "අමතර අදහස්", "விருப்பக் கருத்து"],
 privateReview:["Private review", "පෞද්ගලික සමාලෝචනය", "தனிப்பட்ட மதிப்புரை"],
 commissionBalance:["Commission balance", "කොමිස් ශේෂය", "கமிஷன் நிலுவை"],
 settlementHistory:["Recent settlements and adjustments", "මෑත පියවීම් සහ ගැළපීම්", "சமீபத்திய தீர்வுகளும் சரிசெய்தல்களும்"],
 incomingRides:["Incoming rides", "ලැබෙන ගමන්", "வரும் பயணங்கள்"],
 rideRequests:["Ride requests", "ගමන් ඉල්ලීම්", "பயணக் கோரிக்கைகள்"],
 backOffers:["Back to offers", "ගමන් ඉල්ලීම් වෙත ආපසු", "பயணக் கோரிக்கைகளுக்குத் திரும்பவும்"],
 newRides:["New rides will appear here.", "නව ගමන් මෙහි දිස්වනු ඇත.", "புதிய பயணங்கள் இங்கே தோன்றும்."],
 checkingRides:["Checking for rides…", "ගමන් සොයමින්…", "பயணங்களைத் தேடுகிறோம்…"],
 changeRoute:["Change destination or stops", "ගමනාන්තය හෝ නැවතුම් වෙනස් කරන්න", "இறங்கும் இடம் அல்லது நிறுத்தங்களை மாற்றுங்கள்"],
 freshLocation:["Waiting for a fresh position.", "නව ස්ථාන තොරතුරක් බලාපොරොත්තුවෙන්.", "புதிய இருப்பிடத் தகவலுக்காகக் காத்திருக்கிறது."],
 mapsError:["Could not open Google Maps.", "Google Maps විවෘත කළ නොහැකි විය.", "Google Maps திறக்க முடியவில்லை."],
 signInError:["Could not sign in. Check your connection and try again.", "පිවිසිය නොහැකි විය. සම්බන්ධතාව පරීක්ෂා කර නැවත උත්සාහ කරන්න.", "உள்நுழைய முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்."],
 sessionSaveError:["Could not save your session on this device. Please try again.", "මෙම උපාංගයේ සැසිය සුරැකිය නොහැකි විය. නැවත උත්සාහ කරන්න.", "இந்தச் சாதனத்தில் அமர்வைச் சேமிக்க முடியவில்லை. மீண்டும் முயலவும்."],
 language:['Language','භාෂාව','மொழி'],
 home:['Home','මුල් පිටුව','முகப்பு'],
 rides:['Rides','ගමන්','பயணங்கள்'],
 myRides:['My rides','මගේ ගමන්','எனது பயணங்கள்'],
 account:['Account','ගිණුම','கணக்கு'],
 earnings:['Earnings','ඉපැයීම්','வருமானம்'],
 back:['Back','ආපසු','பின்னால்'],
 signIn:['Sign in','පිවිසෙන්න','உள்நுழைக'],
 signOut:['Sign out','ඉවත් වන්න','வெளியேறு'],
 email:['Email','විද්‍යුත් තැපෑල','மின்னஞ்சல்'],
 password:['Password','මුරපදය','கடவுச்சொல்'],
 showPassword:['Show password','මුරපදය පෙන්වන්න','கடவுச்சொல்லைக் காட்டு'],
 hidePassword:['Hide password','මුරපදය සඟවන්න','கடவுச்சொல்லை மறை'],
 continue:['Continue','ඉදිරියට','தொடரவும்'],
 signingIn:['Signing in…','පිවිසෙමින්…','உள்நுழைகிறது…'],
 signInPrompt:['Sign in to your account.','ඔබේ ගිණුමට පිවිසෙන්න.','உங்கள் கணக்கில் உள்நுழைக.'],
 riderWelcome:['Book a ride','ගමනක් වෙන්කරන්න','பயணத்தைப் பதிவு செய்யுங்கள்'],
 driverWelcome:['Drive with Yamu','Yamu සමඟ ධාවනය කරන්න','Yamu உடன் ஓட்டுங்கள்'],
 whereTo:['Where to?','කොහෙද යන්නේ?','எங்கே செல்ல வேண்டும்?'],
 searchOrMap:['Search or select on map','සොයන්න හෝ සිතියමෙන් තෝරන්න','தேடுங்கள் அல்லது வரைபடத்தில் தேர்ந்தெடுங்கள்'],
 plan:['Plan your ride','ගමන සැලසුම් කරන්න','பயணத்தைத் திட்டமிடுங்கள்'],
 schedule:['Schedule ride','ගමන කලින් වෙන්කරන්න','பயணத்தை முன்பதிவு செய்யுங்கள்'],
 confirm:['Confirm your ride','ගමන තහවුරු කරන්න','பயணத்தை உறுதிசெய்யுங்கள்'],
 vehicle:['Choose a vehicle','වාහනයක් තෝරන්න','வாகனத்தைத் தேர்ந்தெடுங்கள்'],
 drive:['Drive','ධාවනය','ஓட்டுங்கள்'],
 verification:['Driver & vehicle','රියදුරු සහ වාහනය','ஓட்டுநர் மற்றும் வாகனம்'],
 requested:['Waiting for a driver','රියදුරෙකු සොයමින්','ஓட்டுநருக்காகக் காத்திருக்கிறது'],
 assigned:['Driver assigned','රියදුරෙකු පවරා ඇත','ஓட்டுநர் நியமிக்கப்பட்டார்'],
 arrived:['At pickup','නංවා ගැනීමේ ස්ථානයේ','ஏற்றும் இடத்தில்'],
 in_progress:['On the way','ගමන අතරතුර','பயணம் நடைபெறுகிறது'],
 completed:['Ride completed','ගමන අවසන්','பயணம் முடிந்தது'],
 cancelled:['Ride cancelled','ගමන අවලංගුයි','பயணம் ரத்தானது'],
} as const;
export type Message=keyof typeof messages;
const key='yamu-mobile-language';
const column={en:0,si:1,ta:2} as const;
export function translate(language:Language,id:Message,vars?:Record<string,string|number>){
 return messages[id][column[language]].replace(/\{(\w+)\}/g,(token,key)=>String(vars?.[key]??token));
}
let currentLanguage:Language='en';
export function isEnglish(){return currentLanguage==='en';}
export function localized(id:Message){return translate(currentLanguage,id);}
const Context=createContext({language:'en' as Language,t:(id:Message,vars?:Record<string,string|number>):string=>translate('en',id,vars),select:async (_:Language)=>{}});
export const useLanguage=()=>useContext(Context);

export function LanguageProvider({children}:{children:ReactNode}){
 const [language,setLanguage]=useState<Language>('en');
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let current=true;
  async function restore(){
   try{
    const saved=await SecureStore.getItemAsync(key);
    if(current&&(saved==='si'||saved==='ta'||saved==='en')){currentLanguage=saved;setLanguage(saved);}
   }catch{/* Default to English when device storage is unavailable. */}
   finally{if(current)setReady(true);}
  }
  void restore();
  return()=>{current=false;};
 },[]);
 async function select(next:Language){
  await SecureStore.setItemAsync(key,next);
  currentLanguage=next;setLanguage(next);
 }
 return ready?<Context.Provider value={{language,t:(id,vars)=>translate(language,id,vars),select}}>{children}</Context.Provider>:null;
}
