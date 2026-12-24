<p align="center"><img src="assets/icon.png" width="120" alt="Thabbit icon"></p>

<h1 align="center">Thabbit · ثبّت</h1>

<p align="center"><b>Keep the Qur'an firm in your heart.</b><br>
A free, offline Qur'an revision app for Android, in English, العربية and اردو.</p>

> وَقَالَ ٱلَّذِينَ كَفَرُوا۟ لَوْلَا نُزِّلَ عَلَيْهِ ٱلْقُرْءَانُ جُمْلَةً وَٰحِدَةً ۚ كَذَٰلِكَ لِنُثَبِّتَ بِهِۦ فُؤَادَكَ ۖ وَرَتَّلْنَـٰهُ تَرْتِيلًا
>
> Al-Furqan 25:32

## What it does

**Read, and it records itself.** Open the Madina mushaf and read. The app marks the pages, keeps your place and works out from your own speed when you will finish.

- **Tracking:** your own categories (new lesson, revision, anything), each with its range, daily target and reminders
- **Memorising:** recite with the page covered and reveal it line by line, mark where you slip, and see which pages are fading
- **Translation and tafsir:** English, Urdu and Arabic, word by word, and tafsir for any ayah
- **Hadith:** Bukhari, Muslim, Abu Dawud, Tirmidhi, an-Nasa'i, Ibn Majah, Malik's Muwatta and an-Nawawi's Forty, with gradings and search
- **Du'as:** daily du'as, ruqyah and the names of Allah
- **Prayer:** times, adhan, iqama reminders, qibla and the Hijri date
- **Yours:** backups you keep, light and dark, no account

## Privacy

Everything is stored on your phone and works with wifi and data off. The internet is used only when you ask to download another language.

## Please know

The hadith translations and the word by word meanings are **machine translations from the Arabic, not yet reviewed by a scholar**. The Arabic is the source. If you find a mistake, please [open an issue](https://github.com/ahm3nix/thabbit/issues/new) with the book and number, or the surah and ayah.

## For developers

Expo SDK 57, React Native, SQLite with Drizzle.

    npm install
    npm run typecheck

The hadith database (280 MB) is too large for GitHub, so the app cannot be built from this folder alone. `translations/` holds its English and Urdu as text.

## Sources and rights

- Mushaf: DigitalKhatt, by Amine Anane, with Tarteel (MIT; font under the SIL Open Font License)
- Qur'an text and translations: [tanzil.net](https://tanzil.net), for non-commercial use, and [QuranEnc.com](https://quranenc.com)
- Tafsir: [Quranpedia.net](https://quranpedia.net) and QuranEnc.com
- Hadith Arabic: [hadith-api](https://github.com/fawazahmed0/hadith-api)
- Prayer times: the adhan library (Batoul Apps); towns from [GeoNames](https://www.geonames.org), CC BY 4.0

The full list is in the app under Settings, Sources. These works belong to the people named and stay under their own terms. If you hold rights in something here and object to its use, open an issue and it will be removed.
