# DreamTeam Manager

Windows desktop application for managing and automating **DreamTeam** game accounts.
It combines automated play, market tools, scouting and daily routines in one interface, and can run several accounts at the same time.

## Features
- **Auto Play:** automated matches with match control, start gates and an injury guard
- **Daily routines:** daily rewards, quizzes, daily slots and batch runs across accounts, with a daily summary
- **Trading Hall:** fast market scanner, auto trade engine, auto buy and value prediction
- **Scout and Hunter:** player scouting and targeted searches with watch alerts
- **Squad and items:** players, rosters, skills, equipment, bag, card factory and synthesis
- **Competitions:** tournaments (including live tournaments), tower, PvP, Big3 and draft
- **Multi-account:** account groups and roles, profiles, health checks and activity archive
- **Task engine:** scheduled tasks with a plugin API (see [`docs/TASK_PLUGIN_API.md`](docs/TASK_PLUGIN_API.md))
- **Bilingual UI and in-app guide:** Turkish and English

## Tech stack
| Area | Technologies |
|---|---|
| Desktop shell | Electron |
| UI | React 19, Vite |
| Automation | Playwright, Socket.IO client |
| Backend services | Supabase |
| Packaging | electron-builder (NSIS installer and portable build) |
| Tests | Node.js test runner (`tests/`) |

## Project structure
```
src/main/        Electron main process and services (automation, market, tasks, licensing)
src/renderer/    React user interface
src/shared/      Code shared by both processes
default-tasks/   Built-in task plugins
supabase/        Database schema and edge functions
scripts/         Build and maintenance scripts
tests/           Unit tests
```

## Getting started
Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # development mode (Vite + Electron)
npm run dist       # Windows installer
```

---

# DreamTeam Manager

**DreamTeam** oyun hesaplarını yönetmek ve otomatikleştirmek için geliştirilmiş bir Windows masaüstü uygulaması.
Otomatik oynatma, pazar araçları, scout ve günlük rutinleri tek bir arayüzde topluyor. Birden fazla hesabı aynı anda çalıştırabiliyor.

## Özellikler
- **Otomatik oynatma:** maç kontrolü, başlatma kontrolleri ve sakatlık korumasıyla otomatik maçlar
- **Günlük rutinler:** günlük ödüller, quizler, günlük slotlar ve hesaplar arası toplu çalıştırma, günlük özet
- **Trading Hall:** hızlı pazar tarayıcı, otomatik takas motoru, otomatik satın alma ve değer tahmini
- **Scout ve Hunter:** oyuncu arama, hedefli tarama ve takip uyarıları
- **Kadro ve eşyalar:** oyuncular, kadrolar, yetenekler, ekipman, çanta, kart fabrikası ve sentez
- **Yarışmalar:** turnuvalar (canlı turnuvalar dahil), kule, PvP, Big3 ve draft
- **Çoklu hesap:** hesap grupları ve rolleri, profiller, sağlık kontrolleri ve aktivite arşivi
- **Görev motoru:** eklenti API'si olan zamanlanmış görevler
- **İki dilli arayüz ve uygulama içi rehber:** Türkçe ve İngilizce

## Çalıştırma
Node.js 20 veya üstü gerekir.

```bash
npm install
npm run dev        # geliştirme modu
npm run dist       # Windows kurulum dosyası
```

Sürüm notları için [`README_TR.md`](README_TR.md) dosyasına bakın.
