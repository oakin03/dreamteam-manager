// Guide (English; Filipino is looked up from these texts). Each section: what it is for,
// step by step, buttons, rules, tips and what to do when something goes wrong.
export const GUIDE_EN = {
  title: "Guide",
  subtitle: "The user manual: what each page is for, how to use it and how it works",
  search: "Search the guide…",
  empty: "No topic matches the search.",
  head: { what: "What is it for?", steps: "Step by step", buttons: "Buttons and fields", rules: "How does it work?", tips: "Tips", problems: "If something goes wrong" },
  intro: "DreamTeam Manager does the repetitive work of the game for you: it plays matches, finishes the daily tasks, signs players from Scout and trades them between accounts, collects market sales and plays modes like PVP, Tower and Go-up. Most of it runs in the background without a browser, and everything it does is written to the Activity page. If you are new, read “Getting started” and “Basic terms” first.", // @strip(match)
  //@only(match) intro: "DreamTeam Match and Cards does the repetitive work of the game for you: it plays matches, finishes the daily tasks, plays modes like PVP, Tower, Go-up and Daily Boss, registers for tournaments, and synthesizes and activates your cards. Most of it runs in the background without a browser, and everything it does is written to the Activity page. If you are new, read “Getting started” and “Basic terms” first.",
  sections: [
    {
      id: "start", icon: "🚀", name: "Getting started",
      what: "The shortest way for a first-time user: add the accounts, choose the main account, give roles, then start the automations.",
      steps: [
        "On the Accounts page add your game accounts with “Add Account” (username and password). For many new accounts use “Create accounts”.", // @strip(basic)
        //@only(basic) "On the Accounts page add your game accounts with “Add Account” (username and password).",
        "Make your main account (the one collecting cards) Main with “Make Main”. The other accounts become Side.",
        "If needed, give accounts a role in the Role column: Harcayıcı (spender), Tournament, 2nd Main… (see “Basic terms”).", // @strip(match)
        //@only(match) "If needed, give accounts a role in the Role column: Tournament, Dummy, 2nd Main… (see “Basic terms”).",
        "On the Cards page press “Refresh” to scan the main account's cards, then give players the Card / Sellable / Stock roles in the Player List. Auto Trade decides what to sign from these roles.", // @strip(match)
        //@only(match) "On the Cards page press “Refresh” to scan the main account's cards; Synthesis and Activate work with the main account.",
        "On the Auto Play page select accounts and press “Start selected”: they start playing matches and doing the daily routine.",
        "Turn on the Daily plan switches (Auto Play daily stop, tournament registration, PVP) to have them done every day.", // @strip(basic)
        "When something goes wrong, look at the Activity page first."
      ],
      buttons: [], rules: [],
      tips: [
        "Open the app with the DreamTeam Manager shortcut on the desktop or in the Start menu. If the app is already open, the shortcut brings the open window to the front.", // @strip(match)
        //@only(match) "Open the app with the DreamTeam Match and Cards shortcut on the desktop or in the Start menu. If the app is already open, the shortcut brings the open window to the front.",
        "Whether the app keeps running in the tray when the window is closed is set in Settings → App behaviour."
      ],
      problems: []
    },
    {
      id: "concepts", icon: "📘", name: "Basic terms",
      what: "The words used all over this guide and the app.",
      steps: [],
      buttons: [
        ["Main (main account)", "The account collecting cards. Auto Trade moves Card-role players here and turns them into cards; Cards, Synthesis and Activate work with this account."], // @strip(match)
        //@only(match) ["Main (main account)", "The account collecting cards. Cards, Synthesis and Activate work with this account."],
        ["2nd Main", "A spare main account that acts as main while no Main account is chosen."],
        ["Side (side account)", "Every account other than Main. All roles other than Main (Tournament, Harcayıcı, your own) count as Side in the other automations."], // @strip(match)
        //@only(match) ["Side (side account)", "Every account other than Main. All roles other than Main (Tournament, Dummy, your own) count as Side in the other automations."],
        ["Harcayıcı (spender)", "Side accounts that sign Sellable / Stock players in Auto Trade and put them on the market. They spend their own TK on it, so the TK of Main and the other sides is kept."], // @strip(match)
        //@only(match) ["Harcayıcı (spender)", "Side accounts that take the Sellable / Stock players of Automatic Draft and list them at the Pricing price. They spend their own TK on it; Main's and the other sides' TK is kept."],
        ["Card role", "A player that goes to Main and is turned into a star card."],
        ["Sellable role", "A player that stays on a side account and is sold on the market."],
        ["Stock role", "A player kept on a side account. Only accounts at level 30 or higher sign them (those accounts may get a 5% salary discount)."],
        ["Cheap player", "A player whose price is under Auto Trade's “Maximum price”: it goes to Main and becomes a card whatever its role."], // @strip(match)
        ["Value and Base", "Value is the player's worth today; Base is the floor it can fall to. A player whose salary is at or below its Base gets a BASE badge. When the value falls below Base, tomorrow's Base is the value minus 5%."], // @strip(match)
        ["TK, APK, TIX", "The game's three currencies. Scout signings and trades use TK; market listings use APK or TIX."],
        ["Bench", "The 6 players after the starting five. A roster holds at most 5 + 6 = 11 players; the automations never touch the starting five."]
      ],
      rules: [
        "The game day turns at 19:00 (TR); daily attempts (PVP, Daily Boss, Cheer, tasks) reset at 19:10.",
        "Player values change every day at 11:00 (TR); the app reads the new list around 11:05.",
        "Tournaments start every day at 15:00 (TR).",
        "Some work needs a sign-in to the account. When the app signs in, the account is signed out wherever else it is open (e.g. a game tab in the browser). Reading (Scout list, mail, friends) needs no sign-in." // @strip(match)
        //@only(match) "Some work needs a sign-in to the account. When the app signs in, the account is signed out wherever else it is open (e.g. a game tab in the browser). Reading needs no sign-in."
      ],
      tips: [], problems: []
    },
    {
      id: "general", icon: "💡", name: "Everyday use",
      what: "Conveniences that work everywhere in the app.",
      steps: [],
      buttons: [
        ["Table headers", "Click a column header to sort by it; again to flip, a third time for the original order. Numbers, dates and grades (D- … S+) sort in the right order."],
        ["Stop all automations", "The button at the bottom left stops everything, Scout Hunter included. It stays stopped even after the app is closed and opened again; nothing starts by itself. “Resume” starts the same work again (Auto Play and Scout Hunter if the app was closed in between)."], // @strip(basic,match)
        //@only(basic,match) ["Stop all automations", "The button at the bottom left stops everything. It stays stopped even after the app is closed and opened again; nothing starts by itself. “Resume” starts the same work again (Auto Play if the app was closed in between)."],
        ["Yellow bar", "When the game cannot be reached the app first tries 5 times, 5 seconds apart; if none works the bar shows and it tries every 2 minutes. Everything waits and continues by itself when the game is back."],
        ["Account groups", "At least 3 accounts with the same name and a number at the end (Pipelne1–50, Trophy–Trophy10) show as one group. The group's box selects them all, its name opens it; open groups are remembered."]
      ],
      rules: [
        "Every automation that plays matches (PVP, Tower, Go-up, Quiz, Daily Boss…) stops Auto Play on its accounts first and starts it again afterwards.",
        "Adding accounts to a running job: while PVP, Tower, Go-up, Daily Quiz, Daily Boss, Elite Ascent, Professional, Magic Team, Secret Arena or Run in order runs, the account choice stays open and “Add selected” brings the selected accounts into the running job. New accounts and the ones whose part is over (error, stopped, done) start at once; accounts still working are left alone and the others never stop. In Run in order an added account does its ticked systems in order. Go-up started one after another (with a gap), and a single mode that Run in order or a schedule started, take no accounts here: add them to Run in order.",
        "When the game does not answer for a while (“No reply to …”) the account does not stop: PVP, Tower, Go-up, Daily Boss, Elite Ascent, Professional and Magic Team go on where they were after a growing pause (15 s, 30 s … at most 2 min); a running match is waited for and the played count is kept. After 8 tries the account stops with the error.",
        "When you work on an account by hand (a market listing, a fire), an automation using that account waits only for that account and goes on with the others.", // @strip(match)
        "Tower, PVP, Go-up, Daily Quiz, Synthesis, relisting, Chat and Auto Trade show a Windows notification when they finish." // @strip(match)
        //@only(match) "Tower, PVP, Go-up, Daily Quiz, Synthesis and Chat show a Windows notification when they finish."
      ],
      tips: [
        "Numbers in the sidebar: accounts running Auto Play (blue), market sales waiting to be claimed (green), errors since you last looked (red), Social requests + unread messages (red; an orange ! for mail with rewards only).",
        "The sidebar layout (list names, order) can be changed in Settings → Menu layout."
      ],
      problems: []
    },
    {
      id: "home", icon: "🏠", name: "Daily Summary",
      what: "The app's first page. It counts on one page what every system did on the chosen day: matches, market, buying and Auto Trade, draft, cards, equipment, daily tasks and accounts.", // @strip(match)
      //@only(match) what: "The app's first page. It counts on one page what every system did on the chosen day: matches, cards, daily tasks and accounts.",
      steps: [
        "It opens with today's summary; today refreshes by itself once a minute.",
        "To see an older day, pick it in the date list at the top right.",
        "To see what one account did, open “Per account” at the bottom; accounts are grouped by name prefix."
      ],
      buttons: [
        ["Boxes", "Each box shows how many times the work was done and on how many accounts; work with money also shows the APK / TIX total. In “a / b” boxes the first number is the successes, the second the failures (or losses)."],
        ["Hide zeros", "Hides the boxes of work not done that day; the choice is remembered."],
        ["Refresh", "Calculates the summary again now."],
        ["Errors / warnings", "How many errors and warnings the day's Activity logs have."]
      ],
      rules: [
        "The numbers come from the Activity logs; days whose logs were cleaned up are not in the list.",
        "“Players put on the market” adds up the players Auto Trade, Draft, Scout Hunter and the Trading Hall listed; relistings are counted apart." // @strip(match)
      ],
      tips: ["The details of a number are on the Activity page, where you can search the same day's logs."],
      problems: []
    },
    {
      id: "accounts", icon: "👥", name: "Accounts",
      what: "Where you add, edit and remove game accounts and give them roles. The main account (Main) is chosen here.",
      steps: [
        "Press “Add Account”, enter the username and password, save.",
        "Press “Make Main” on the main account's row.",
        "Give each account a role in the Role column; use “Roles” to add a role or pick colours.",
        "Drag rows to change the order; the other pages use the same order."
      ],
      buttons: [
        ["Open accounts / Open in the browser","“Open accounts” on top opens the accounts you choose (search, Select all), the ↗ button on a row opens that account, in a window of the installed Chrome (or Edge; the sign in and the Cloudflare check happen by themselves, and each account keeps its own Chrome profile so the next open is already signed in) with the saved password. “At once” windows stay open, closing one opens the next; the open account's other jobs (Auto Play etc.) wait until its window is closed. “Stop” empties the queue and closes the windows."],
        ["Add Account", "Adds an account with username and password; you also pick its role (Alliance by default). Customer-role accounts always show right under Main in the lists."],
        ["Edit / Delete", "Changes or removes an account."],
        ["Make Main", "Makes this the main account."],
        ["Refresh", "Reads level, TK, APK and TIX again."],
        ["Roles", "Adds and removes roles and picks their colour. Main, 2nd Main and Alliance (formerly Side) are fixed: they cannot be removed or renamed."],
        ["Quick pick by role", "Every account choice (Daily tabs, PVP, Tower, Tournament registration, Coach, Card Factory, Auto Draft, Equipment, Bag…) has a role menu and two buttons: \"Only this role\" makes the selection the accounts of that role, \"All but this role\" every account outside it. You can still add or remove accounts one by one afterwards."], // @strip(match)
        //@only(match) ["Quick pick by role", "Every account choice (Daily tabs, PVP, Tower, Tournament registration, Equipment, Bag…) has a role menu and two buttons: \"Only this role\" makes the selection the accounts of that role, \"All but this role\" every account outside it. You can still add or remove accounts one by one afterwards."],
        ["Create accounts", "Asks for a prefix, the number of accounts, a common password, a logo and the role of the new accounts (Alliance by default), and opens the accounts in bulk (below)."] // @strip(basic)
      ],
      rules: ["Sign in and Cloudflare: the game took the Cloudflare check off its login page with the 2026-12-22 update; the app now signs in directly and opens no Chrome window. If the game brings the check back (\"Security check failed\"), the app passes it by itself in a small Google Chrome window of its own (Chrome or Edge must be installed; it closes after a quiet minute); if it asks for a click, tick the box in that window. Sessions are kept encrypted, so the accounts do not sign in again when the app is opened again. While the app is open the sessions are checked once a day and kept alive; if the game has ended one, that account signs in again by itself at its next job. If the game refuses a request with \"not authenticated\", that account signs in again right away.", 
        "Passwords are stored encrypted on this computer.",
        "Usable APK / TIX: what would be left if everything were moved to main, shown as x/y. y counts every account; x leaves out side accounts with less than 20 APK (TIX), because those cannot be sent to main. On side accounts the 5% cut is rounded up (at least 3); main has no cut.", // @strip(match)
        "Create accounts: a temporary mail address is taken for each account, the account is opened in the game, the team name is prefix + number, the team is built and the logo chosen; the account is added to the daily routine and its Auto Play started.", // @strip(basic)
        "Accounts are opened 1, 5 or 10 at a time. Numbers continue from the highest one used with that prefix; names taken in the game are skipped.", // @strip(basic)
        "If the game or the mail site refuses, or 5 accounts in a row fail, it stops instead of forcing. If the app closes halfway, it continues on the next start." // @strip(basic)
      ],
      tips: [
        "Accounts sign in without a browser, with the game's own sign-in request; a browser opens only when that fails. This keeps the computer light when many accounts run.",
        "Level, TK, TIX and APK are read every 30 minutes even without Auto Play; a level-up is written to Activity."
      ],
      problems: [
        ["An account keeps opening with a browser", "After 3 errors in a row it tries the sign-in without a browser again. Check its password with Edit."]
      ]
    },
    // @strip-begin(pro,basic,match)
    {
      id: "customer", icon: "🛡️", name: "Customers",
      what: "So that Customer-role accounts gain no XP: every feature that plays a match or gives XP is off for them; switch on here what you want. The choices are not saved; every launch goes back to the defaults.",
      steps: ["Give the account the Customer role on the Accounts page (a fixed role).","On the Customers page tick the features that may run on these accounts; by default only Daily Reward, Daily Sign-in, 600-Day Sign In and tournament registration are on.","For a customer that plays a tournament add the account to the tournament registration list (“Tournament registration” is on by default)."],
      buttons: [
        ["Switches","Daily Reward, Daily Sign-in, 600-Day Sign In, daily task rewards, Friendly / Group Match, tournament registration, PVP, Tower, Go-up, Boss / Ascent / Professional / Magic, Big 3 training, OTS, Daily Quiz, Daily Slot, Cheer, Draft, alliance donation. A switched-off one never runs on a customer account."],
        ["Sign in now","Does Daily Sign-in and 600-Day Sign In (when on) on every customer account at once; one already done today shows “done today”."],
        ["Cards tab","The customers' copy of the Cards page: Teams, Player List, Synthesis, Activate. It works on the customer account you pick instead of the main account, with its own roles and data; it can run at the same time as your Cards page."],
        ["Cards / Settings tabs","The Customers page opens on the Cards tab; Settings is always last. Customers › Cards uses the same roles and player roles as your own Cards page (a change in one shows in the other); followed teams and Reset are the customer's own, and Reset does not delete roles. Customers › Cards has pages at the bottom too, like the Cards page: + opens a new page; every page works with its own customer account, card data and synthesis / activation settings, all at the same time. A tab shows the name of the account chosen on that page (No Team when none). One account runs synthesis / activation on one page at a time (your own Cards pages included)."],
        ["Customer accounts table","The Daily Reward tier and timer, the result of the last sign-ins and whether Auto Play runs."]
      ],
      rules: ["Daily Reward collects the 6 tiers with its own timer, without Auto Play too (no XP).","Daily Sign-in and 600-Day Sign In are done every day at 19:12; when the app opens after 19:12, one minute after the launch.","Auto Play starts on a customer account only by its own Play button; “Start all” and starting selected accounts, groups or roles leave it out.","A switched-off feature never reaches the game for a customer account: bulk jobs leave the customer out (one Activity line) and even a hand-picked one is blocked."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "social", icon: "💬", name: "Social",
      what: "Every account's inbox, friends, private chats, friend requests and blocked players on one page.",
      steps: [
        "Pick an account in the strip at the top. A red number is requests + unread messages, ✉ is mail with rewards.",
        "Choose a tab: Inbox, Friends, Chat, Requests, Blocked, Battle Pass."
      ],
      buttons: [
        ["Inbox · Claim / Claim all", "Collects mail rewards; clicking a mail opens it."],
        ["Friends · Chat / Remove", "Opens the chat or removes the friend (asks first)."],
        ["Friends · Scout", "Opens that friend's free agent board (6 players, renewed every 30 minutes); players can be signed there."],
        ["Chat", "Pick a friend on the left, read and write."],
        ["Requests", "Accept or decline incoming requests; cancel your pending ones. The search finds any team by name (the game's own search) and your own accounts."],
        ["Blocked · Unblock", "Unblocks a player."],
        ["Battle Pass · Read accounts", "Reads the monthly Battle Pass of every account (no sign-in, all at once): the shared level and XP, the free Season and Forge rewards, the daily / weekly tasks and how many rewards can be claimed. The Open button of a row shows that account's tasks (9 daily, 3 weekly) with their progress."],
        ["Battle Pass · Claim free rewards / Claim", "Claims every FREE reward whose level is reached (for all accounts, or for the single account of the row)."]
      ],
      rules: [
        "\"Claim every account's inbox\": claims the reward mails of every account at once (read without signing in, nobody is signed out); then it also claims the FREE Battle Pass rewards of every account. The result notice shows both.",
        "Battle Pass: Season and Forge share one XP (30 levels, 150 XP per level). XP: login 20; PK match 10 (5 a day); Professional 10 (2 a day); PVP 5 (6 a day); Friendly, Group, Draft and Free Agent sign 10 once a day; craft / enhance / refine / enchant 10 (2 a day). Weekly tasks give 100 XP (20 PK, 15 PVP, 10 equipment actions). The paid part and tickets are NEVER used; only free rewards are claimed.",
        "Reading needs no sign-in; sending messages and accepting requests use the account's own session, so it is not signed out of the game.",
        "The app looks for new requests, unread messages and mail with rewards on each account at the interval of its role (Settings tab); if there are any, a number shows in the sidebar, Activity gets an entry and Windows shows a notification.",
        "The game deletes its chat history every day around 19:00; the app keeps what it has seen, so yesterday's chat can still be read.",
        "Mail rewards are not collected automatically (they arrive every 2-3 weeks, so you collect them by hand): use the “Claim every account's inbox” button.",
        "Settings tab: per account ROLE (Main, 2. Main, Side, your own roles…) set how often the badges are read, in minutes, or switch it off. Default is 10 minutes for Main and 2. Main and 60 minutes for every other role; an account is read only when its role interval is due. Accounts of a role that is off are not read and not copied into the chat archive.",
        "The friend request search needs at least 2 letters of the team name; it uses the game's own search and finds every team plus your own accounts, with the friendship status."
      ],
      tips: [], problems: []
    },
    {
      id: "autoplay", icon: "▶️", name: "Auto Play",
      what: "Plays matches on the selected accounts and does the daily routine every day: Daily Signin, 600-Day sign-in, daily tasks, a 100 TK donation on accounts in an alliance, one Friendly Match, one Group Match (3v3 party) and collecting the task rewards.",
      steps: ["With IP routes every IP (the home IP and every server) shows on its own in Match counts; pick it with the buttons at the top. Every IP has its own 20 places and its own at most 20 unlimited accounts. “Last unlimited”: one account per IP can be chosen; it gets 5 matches, plays them in its own turn, then, when no account of that IP waits in line any more, plays on in a free place as if unlimited, and gives the place back after its match when someone gets in line.", "Match counts tab: the game lets at most 20 teams of one IP be in PK matches at the same time. Here you choose how many PK matches run at once (1–20), every account's daily match count (a number or unlimited; it starts again at 19:00 TR) and the order of the roles. Default: Main, 2. Main and Side unlimited (while places last), customers 0, other roles 5. Counted accounts take turns: when one has played all its matches the place goes to the next. An account with its count played gives its place back when its last match ends, shows a grey 'Done for today' in the list and waits without signing in until the next day; our own accounts never meet each other. Bulk set: give the selected accounts, or every account of a role, a number or Unlimited at once; the box on a group row selects the whole group. When Unlimited would go over the places, the first ones in the Accounts order with a place left become unlimited. When you start Tower, Go-up, Daily Boss, Elite Ascent, Professional, PVP, Secret Arena or Quiz on some accounts while Auto Play runs (by hand or on a schedule; a Group Match help too), their Auto Play waits and their PK places go to the other accounts; an account whose run is over gets back in the PK line at once (it does not wait for the others).", 
        "Tick accounts in the table (or pick a group / roles at the top).",
        "Press “Start selected”. For one account use ▶ on its row.",
        "The Status column shows what the account is doing and its last opponent.",
        "To stop at the same time every day, turn on “Daily stop” in the Daily plan and pick the time." // @strip(basic)
      ],
      buttons: [
        ["▶ / ■", "Starts or stops one account."],
        ["Start / Stop selected", "All ticked accounts at once."],
        ["Start selected roles", "Starts the accounts in the roles chosen in the role menu; the choice is remembered."],
        ["Filter tabs and search", "All / Running / Stopped / With problems; the search filters by account name."],
        ["Claim rewards", "Collects the rewards of finished daily tasks and the mail now."],
        ["Refresh tasks", "Reads the Tasks column again."],
        ["Schedule", "Sets a task for a later time (see Scheduled tasks)."], // @strip(basic)
        ["Daily plan · Daily stop", "Stops every Auto Play at the chosen time each day (default 14:55, before the tournament); can start the same accounts again at another time."], // @strip(basic)
        ["Daily plan · Tournament", "Registers for the tournament every day at the chosen time (default 15:48)."], // @strip(basic)
        ["Daily plan · PVP", "Starts PVP Arena every day at the chosen time (default 05:01). When PVP starts, every match mode on these accounts (Tower, Go-up, Boss, Ascent, Professional, Magic Team, Secret Arena) and Toplu Başlat stop; they start again when PVP is over, Toplu Başlat going on where it was. Every day at 19:02 (TR) a daily PVP task still not finished is cleaned up, so a stuck one never blocks the next day's PVP. With \"Share the accounts night / day\" on, so the game's servers are not loaded, the accounts of every IP (home IP and each server in Network routes) are split half and half in account order: one half plays the night arena (05:00) at the time above, the other half the day arena at the second time (default 17:01). The day is reset at 19:10, then comes the night arena, then the day arena: attempts the night half leaves are played in the day arena, what the day half leaves is lost at the reset."], // @strip(basic)
        ["Daily Reward switch", "When on, the Stadium's Daily Reward gift is collected when due even on accounts not running Auto Play. One leader account for everybody (not Main / 2. Main; the first suitable account in account order) waits for the next tier timer; when it ends, every account claims at once (200 at a time at most). An account whose timer differs from the leader's (claimed by hand, cooldown, another tier, in a match, an error) gets a waiter of its own until it is back in step."]
      ],
      rules: [
        "Start opens the accounts one by one (so they meet different opponents); Stop stops all selected accounts at once. The bulk start runs in the background: Stop — from this page, after leaving it, or with “Stop all automations” — skips the accounts not started yet and stops the one being started as soon as it is up.",
        "Group Match: only parties led by one of our accounts are joined (we press Find match); with none open a new party is made. Strangers' parties are never joined, but strangers may join ours. In a full party a member not ready for a minute is put out. After the match the party is left (an account in a party cannot play Quick Play). An account over the salary cap cannot play Group Match.",
        "The daily routine runs on the first start after 19:10, or at 19:12 while running.",
        "Accounts search Quick Play one after another, so your own accounts do not meet each other. An opponent that is one of your accounts shows in orange.",
        "If the team goes over the salary cap, Auto Play stops on that account and warns you.",
        "When the daily PK limit is reached, Quick Play waits on that account until the 19:10 reset; if the game still refuses right after the reset it tries again every 5 minutes (it does not wait a whole day).",
        "Day change: no need to stop and start Auto Play. From 19:00 to 19:12 (while the game's day turns) the daily routine and reward claims wait; at 19:12 the routine starts by itself on every account, and an account in its routine does not enter Quick Play.",
        "Daily Reward has 6 steps a day; the table shows e.g. “4/6 01:23:45” (next step and time left), and waits for 19:00 at 6/6.",
        "The alliance donation is made once a day; it is skipped that day if TK is short or the account has just joined the alliance.",
        "The three Daily plan lines are independent; the Tournament and PVP lines use the accounts last chosen on their pages.", // @strip(basic)
        "When Quick Play cannot start because of an empty starter slot, the game's “Auto Lineup” is called and the next try plays."
      ],
      tips: [
        "“Daily” shows whether today's routine is done; “Tasks” shows tasks left / total.",
        "On a new account the Daily Signin streak (“Start my streak”) is started by itself."
      ],
      problems: [
        ["An account stopped with “Salary cap”", "The team's total salary is over the game's limit. Sell or fire a bench player, then start again."],
        ["An account keeps showing “in a match”", "If the account is already in a match, the app waits for it to end and then goes on."]
      ]
    },
    // @strip-begin(basic)
    {
      id: "schedule", icon: "⏰", name: "Scheduled tasks",
      what: "Sets a job for a later time: tournament registration, claiming market sales, relisting yesterday's listings or PVP Arena.", // @strip(match)
      //@only(match) what: "Sets a job for a later time: tournament registration, claiming market sales, relisting yesterday's listings, PVP Arena or Go-up.",
      steps: [
        "Press “Schedule” on the Auto Play page.",
        "Choose the task, the time, the accounts and “Parallel / One by one”, then save.",
        "Waiting tasks are listed; you can delete them."
      ],
      buttons: [
        ["Task", "Tournament registration, Market: claim sales, Market: relist yesterday's listings, PVP Arena."], // @strip(match)
        //@only(match) ["Task", "Tournament registration, Market: claim sales, Market: relist yesterday's listings, PVP Arena, Go-up."],
        ["Parallel / One by one", "Run the accounts together or one after another."]
      ],
      rules: [
        "When the time comes, whatever runs on the chosen accounts is stopped, the preparation time passes, the task runs, and the stopped work starts again afterwards.",
        "If the app closes during a task, the stopped work is started again on the next start.",
        "The tournament and PVP lines of the Daily plan add a one-time task here every day." // @strip(match)
        //@only(match) "The tournament and PVP lines of the Daily plan add a one-time task here every day."
      ],
      tips: [], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "cardfactory", icon: "🏭", name: "Card Factory",
      what: "Gives a target account as many cheap players (Scout price at or under the max price) as you want from side accounts and turns all of them into cards there. No roles: no Satılabilir, Stok or extra card role. The count is kept between runs.",
      steps: [
        "Enter the target account, the max price (e.g. 70 TK), how many players (e.g. 50000) and how many side accounts work at once (1–20).",
        "Choose the side accounts. The target signs off its own Scout too.",
        "“Check TK” shows whether the target's TK covers the rest. If not, it does not start.",
        "Press Start. After a stop, “Continue” goes on from the count (e.g. 34567 → 50000)."
      ],
      buttons: [
        ["Start / Continue", "Starts at 0 or goes on from the count. The target's TK is checked first: without TK for the remaining players × max price it does not start."],
        ["Start from 0", "Sets the count back to 0 and starts (asks first)."],
        ["Also add the players with the Kart role", "When on, besides the players under the max price, the players you gave the Kart role (Players / Cards page) are signed whatever their price and made into cards. So the TK spent can be more than the TK check says: if the TK warning comes up, “Start anyway” passes it. If the target runs out of TK it warns and stops; move TK to the target and press “Continue”."],
        ["Card count per target", "With several targets each target can get its own card count (e.g. Yozgat 300, Eithan 500, OdunSpor 200); a target left empty uses “How many players”. The side accounts of a target that reaches its count (those holding none of its players) are split at once by role among the targets still running, so they do not sit idle; Activity gets “reached its count · its side accounts went on for the others”. After Stop, or when a target stopped on an error, nothing is moved."],
        ["Reset", "When the goal is reached the result (Done, the count, the account table) stays on screen and Start is off. Reset (when not running, asks first) clears the count and the last result; the targets, sides, price, player count and end time stay. Factory players still waiting on sides / the target stay too and are given to the target and made cards in the next run. The next Start counts from 0."],
        ["Stop", "Running turns end; players left on sides are given to the target in the next run."],
        ["End time", "Optional time (HH:MM, system clock). Once reached, the box empties. When it comes Card Factory stops as if Stop was pressed (the count is kept, Continue later) and Activity gets “End time reached, stopped”. A time earlier than now means that time tomorrow. Empty = no end time. Changing it while running re-arms the timer, clearing it cancels it; while running “will stop at …” shows next to Start."]
      ],
      rules: [
        "Every account uses its own Scout, its free daily callbacks (no Callback items) and its existing friends' Scouts; it befriends nobody (so the friend lists of our other accounts do not fill up).",
        "A side with a full roster trades its players to the target; trade rooms on the target go one after another, with the room name and password entered on the Auto Trade page (the factory's own are used only while Auto Trade has none). The target makes a full bench into cards at once. After a Make the game allows the next one only 5 seconds later (asking again and again in that wait locks it for 2 minutes), so Makes go 5.3 seconds apart (~11 a minute, each a whole bench). When the game says “wait”, exactly that long is waited, any other refusal is tried again a little later and the run goes on.","The target scouts its own Scout and its friends' Scouts too; when its roster is full it makes cards first, then scouts on from where it was. The sides' trades do not wait while it scouts (the target is busy only for one signing or one Make at a time).","The Scout of each of our accounts is signed off by that account itself in its turn (no friend 10-minute rule); a friend's Scout found closed or empty is remembered for every account, not read again and again.",
        "Only players this service signed are traded and made into cards; the accounts' own players are never touched.",
        "Trades carry 5 players (the game's trade limit); a side that found no more gives what it has in a smaller trade. The target makes its own signings into cards at 6 and the traded ones after every 5; with no room for a full trade it makes cards first, then takes the trade. No more players are signed than the goal needs (with 49 995 made and a goal of 50 000 only 5 more are signed). Stop signs nothing new: it gives the signed players to the target, makes them into cards, counts them, then stops (Stop now stops at once); the end time stops the same way. The Preparation button reads the benches of the chosen accounts (target + sides); the players you mark (also ones you signed yourself, not the factory) are traded to the target, made into cards and counted. The factory's started players come already marked and are finished too; nothing new is signed. Players that cannot be traded (starting five, equipped, temporary, X, 1-salary) cannot be chosen.",
        "Accounts Auto Trade uses cannot be chosen; while it runs, Auto Play and other work stop on its accounts and start again afterwards."
      ],
      tips: ["The real limit is how many cheap players the Scouts show: more side accounts, faster."], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "autotrade", icon: "🔁", name: "Auto Trade",
      what: "Signs suitable players from Scout and moves them with trades to the right account: Card-role and cheap players go to Main and become cards; Sellable / Stock players stay on side accounts or spenders (Harcayıcı) and go on the market. The starting five are never touched.",
      steps: [
        "First give players their roles on the Cards page (Card, Sellable, Stock). Auto Trade signs only players whose role or price fits.",
        "Choose the accounts in Accounts. If Main is not ticked, pick the account acting as main for this run.",
        "In Roles choose which role goes which way: Side → Main (to become cards), Main → Side (to stay on side accounts).",
        "Enter the maximum price: players at or under it go to Main and become cards whatever their role (under 50 = roles only).",
        "Enter the trade room name and password; choose the Loop (Single run, A number of runs, Endless) and how many accounts work at the same time (1–6, 3 recommended).",
        "To use spenders turn on “Use friends' Scouts” and set the TK floor. Enter the sale prices in the “Auto Pricing” tab.",
        "Press “Start”. You are warned if another system uses these accounts; “Stop and start” goes on.",
        "For accounts that already have bench players, decide per player: List on market, Include in trade, Turn into card, Fire or Do nothing. Players with salary 1 that cannot be traded only have Fire and Do nothing. These decisions are done for all accounts together before any Scout; a player that comes to the bench later is left alone.",
        "Hazırlık (Prepare): with the Prepare button next to Start (or Only prepare in the start window) the bench decisions are carried out without starting Auto Trade: players to list are listed, players to fire are fired, Include in trade / Turn into card players go to main at once and main turns them into cards, Satılabilir go to a spender. No Scout is read. Started within an hour, these accounts are not checked again.",
        "Follow the work in Live status. At the end sell what is left on the sides with “List on market”."
      ],
      buttons: [
        ["Hide / show equipped players (Prepare / start window)","The button above the bench table hides or shows the bench players who wear equipment; an equipped player shows how many pieces he wears. While they are hidden the bulk buttons only apply to the shown players. The choice is remembered."],
        ["Bulk choice (preparation / start dialog)","The List all on market / Include all in trade / Turn all into cards / Fire all / Reset all buttons above the bench table mark every player's choice at once; with several accounts the same buttons sit at the top of each account for that account only. Nothing is done right away: you check the list, change single players if you want and confirm with the button at the bottom. A choice that does not fit a player (e.g. card for a fire-only player) leaves that player as it was."],
        ["Start / Pause / Resume", "Pause holds the work at a safe point; while it waits the spenders list the players they hold (cheap players are left alone). Resume continues from there."],
        ["Stop / Continue where it stopped", "Stops; before that the cheap players waiting for main on the sides go to main (fired when main's TK is not enough) and the spenders list their players. The steps left and a countdown are shown. You can continue from the same point later."],
        ["Reset progress", "Clears the saved progress; everything starts over."],
        ["Rules by account role", "For each account role other than Main, limits what is signed from Scout (Sellable / Card / Cheap) and gives the role its own price limit. The spender line counts too."],
        ["Only sign Satılabilir and Stok players", "Off by default. When on, no Kart players and no cheap players under the price limit are signed; only Satılabilir and Stok. In this mode main scouts and reads its friends' boards in its own turn, hands what it got to the spenders and closes; then 10 sides work at once without ever opening main, each hands its players to a spender no other side is using at that moment, and the spender lists them right away (with no spender free the side lists them itself)."],
        ["Treat Base players as sellable", "Players in a team whose actually paid salary is at or below Base count as Sellable and are not turned into cards."],
        ["Use tomorrow's Base", "The salary is compared with tomorrow's Base (Base × 0.95): with Base 50 a 50-salary player is not Base, a 48-salary one is."],
        ["Use friends' Scouts (spender network)", "After their own Scout the accounts also look at their friends' Scouts. Auto Trade makes the friendships itself; Main's friend list is never touched. A Satılabilir / Stok player on the Scout of a spender whose turn in this run is still to come is left alone: that spender signs it itself in its turn (no trade back needed). What the spenders sign (Satılabilir / Stok) goes to the market as soon as each side's turn ends (not only at the end of the cycle). When Auto Trade stops for another task (e.g. a listing by hand) the spenders still list first; only your second Stop cuts that."],
        ["Auto Pricing tab", "The price at which the spenders list Sellable and Stock players. At the top there are two default prices: Sellable (20 APK at first) and Stock. Below, for every player with the Sellable or Stock role: its own price, a price used when it was signed 5% off, and a “Lv30+ only” box. Players missing their normal or 5%-off price are marked orange and shown under “No price yet” (with “Fire if not 5% off” only the 5%-off price is needed); a row does not vanish while you type its price. A player without a price is listed at the default price. The × in the Role column removes the role (the player leaves the list), “+ role” adds one. “Add a player to the list” searches by name; picking a player asks with which role (Sellable / Stock) it joins; a player without a role cannot be on this list. Changes are saved at once and count while Auto Trade runs too."],
        ["5% off price", "Used when the player was signed 5% off by a Lv30+ account (at Base or not). Example: a player valued 2470 signed 5% off at 2347 is listed at the 5% off price you entered for it. Empty means its normal price."],
        ["Lv30+ only", "A Sellable player you mark is signed only by Lv30+ accounts, like Stock: first a Lv30+ spender, otherwise another Lv30+ account through a friend for the moment. For Stock players this is always on."],
        ["Fire if not 5% off", "When a player you mark was not signed 5% off, the spender does not list it but fires it; when it was signed 5% off it is listed as usual. It gets rid of junk copies. Firing cannot be undone; ticking the box asks first and every fire is written to Activity."],
        ["Spender friends per account", "How many spenders each account is friends with; when one runs out of TK the next one signs."],
        ["Spender TK floor", "A spender that would fall under this TK after a signing is not used."],
        ["Build the friend network now", "Makes the friendships right away instead of waiting for the cycle."],
        ["Spender market list", "Players the spenders put on the market: Value, Salary, Base and sale price. Select rows and use “List selected again” or “Take selected off market and fire”; every row has its own buttons too."],
        ["List on market", "At the end, the players left on the sides: choose price and currency and list. Fire / Fire all on a row fires them (asks first)."],
        ["Players turned into cards", "How many players became cards in this run and in total; “Reset table” clears the numbers."],
        ["End time", "Optional time (HH:MM, system clock). Once reached, the box empties. When it comes Auto Trade stops as if Stop was pressed (same wrap-up) and Activity gets “End time reached, stopped”. A time earlier than now means that time tomorrow. Empty = no end time; it can be changed or cleared while running. After an app restart and Continue the time still applies (a passed one stops it right away). With several targets each target stops its own run at the same time."]
      ],
      rules: ["Only sign Kart players: only Kart-role players are signed and made into cards on the target account; no cheap players, Satılabilir, Stok or Base. It cannot be ticked together with \"Only sign Satılabilir and Stok\".", "Side accounts with nothing to do are not signed in: every side's Scout and its friends' Scouts are read without a sign-in; with no player to take, no free refresh left (and no Callback item used) and no player of this run on it, the account is skipped. When main has players to hand to the sides, the next side is opened anyway. The TK of the accounts is read every few minutes, all at once (not again before every side).", 
        "With \"Keep Auto Play running\" auto Play keeps running on these accounts (in socket mode it does not clash with Auto Trade; only accounts that fell back to browser mode are stopped for a moment). Over the salary cap Auto Play does not stop: it tries again as soon as Auto Trade lists, trades, fires or makes cards on that account, otherwise every 2 minutes; when 10 tries (about 20 minutes) do not get it under the cap it stops and alerts as before.",
        "Before starting, the rosters and TK of the chosen accounts are read without signing in. Accounts under level 10 are not used (trading opens at level 10 in the game).",
        "A roster is 5 + 6 = 11; only the bench is used. Equipped, X and temporary players are never moved.",
        "Main goes to Scout and signs every suitable player; when the bench is full it turns the card players into cards and gives the side-bound ones to the side with the most TK.",
        "Then the sides open from the most TK to the least. The side makes the room, Main joins with the password; one trade carries both directions and each side gives at most 5 players. The TK difference is the difference between the players' salaries.",
        "A side without enough TK is skipped. If a problem cannot be solved, the work stops; fix it and press “Continue where it stopped”.",
        "When Main is running out of TK the work does not stop: sides sign players for Main only as far as Main can pay for them in the trade. In Main's own Scout a player it cannot afford is skipped and cheaper ones are still signed. If Main still cannot pay a whole trade, the part it can pay goes through; the rest waits on the side and is written to Activity.",
        "When Auto Trade is stopped (by hand, by “Stop all automations” or by a scheduled task such as PVP) or stops with an error, the cheap players on the sides first go to main or are fired and the spenders list their players. So salary caps do not stay full and tournaments are not missed. Press Stop a second time to stop at once.", // @strip(basic)
        //@only(basic) "When Auto Trade is stopped (by hand or by “Stop all automations”) or stops with an error, the cheap players on the sides first go to main or are fired and the spenders list their players. So salary caps do not stay full and tournaments are not missed. Press Stop a second time to stop at once.",
        "Main's TK is counted for all sides together: the sides (on their own Scouts and on friends' Scouts) never buy more than main can pay. When main's TK is too low for the cheap players Auto Trade gives a notice and stops; send TK to main and press Continue.",
        "It works 5 at a time: as soon as a side holds 5 players for main it trades with main before signing a 6th; when 5 Satılabilir / Stok are collected they go to a spender, who lists them. What is left at the end of the turn is traded too.",
        "When another task (a Trading Hall buy, a scheduled task…) needs an account Auto Trade uses, Auto Trade stops for a moment and comes back as it was afterwards: paused stays paused, and if you pressed Stop meanwhile it does not start again. In this short stop the cheap players are not traded, only the spenders list.", // @strip(basic)
        //@only(basic) "When another task (a Trading Hall buy, for example) needs an account Auto Trade uses, Auto Trade stops for a moment and comes back as it was afterwards: paused stays paused, and if you pressed Stop meanwhile it does not start again. In this short stop the cheap players are not traded, only the spenders list.",
        "A few sides work at the same time (the number in the settings); trades with main still go one by one. Live status shows how many accounts of this cycle are done, when the cycle should end, and the active time of Auto Trade (stops and pauses not counted). A friend's Scout read once is not read again before its own refresh (30 minutes).",
        "Base rule: for a player whose value fell below its Base, the player counts as Base when its salary is at or below value × 0.95. A player whose salary equals its value is not Base.",
        "If a player's roles point both ways (e.g. Sellable + Card), Auto Trade stops and asks: turn into card, keep as sellable or leave it.",
        "Spender: a spender with enough TK signs a Sellable / Stock player directly. When its roster is full or the same player comes, it lists all the Sellable / Stock players on its bench at once.",
        "If no spender can sign (daily limit, no TK), Main or a side signs and gives the player to a spender in a trade; if that fails too, the side keeps it.",
        "At the end of every cycle and at the start of a run every spender's bench is checked, so no Sellable / Stock player is left unlisted.",
        "Stock players are signed only by accounts at level 30 or higher. Order: a level 30+ spender first, otherwise another level 30+ account. If they are not friends, a temporary friendship is made and removed after the signing. If there is no level 30+ account, the player is skipped and Activity says so.",
        "For speed, spender connections are kept open for a few minutes (at most 4), so a listing or trade does not wait for a new sign-in.",
        "In a loop each account gets its turn again when its Scout refreshes (30 minutes). At the end of each cycle the Main cards are scanned.",
        "The form choices are saved as you change them; the page comes back with your last choices after closing it or restarting the app."
      ],
      tips: [
        "In the spender market list a row whose price you change is selected by itself; a row listed again successfully leaves the table. Your selection is kept when you go to another page and come back.",
        "When you list or fire on an account by hand, Auto Trade waits only on that account; the whole run does not stop.",
        "At the end an “Auto Trade finished” entry with the numbers signed, turned into cards and traded is written to Activity.",
        "If a player you do not know keeps being signed, look at “Players with a role that are not in the list” under Cards → Player List; an old role may be left there."
      ],
      problems: [
        ["“Auto Trade stopped · needs you”", "The error box says why (not enough TK, the player is already on the other account…). Fix it in the game and press “Continue where it stopped”."],
        ["“Waiting for a market listing”", "A side's roster is full of players that stay. In the window choose for every player: List (the price comes from Auto Pricing, you can change it), Fire (cannot be undone) or Hold (stays in the roster, shows in “List on market” under the page and is not asked about again). The “All:” buttons give every player the same choice. OK opens once every player has a choice; the work is done and Auto Trade goes on."],
        ["A Stock player was not signed", "Stock needs an account at level 30 or higher. A “Stock skipped” entry in Activity means there was no account at that level."],
        ["A player was left on a spender's bench", "It is put on the market by itself at the end of the next cycle or on the next start."]
      ]
    },
    // @strip-end
    {
      id: "pvp", icon: "⚔️", name: "PVP Arena",
      what: "The selected accounts play PVP Arena until their 10 daily attempts are used. Each account's attempts left, PVP points, points gained today and league are shown.",
      steps: [
        "Press “Refresh status” to see whether the arena is open and the attempts left.",
        "Select the accounts (a group's box selects them all).",
        "Press “Start PVP”. Auto Play stops on those accounts and starts again when PVP is over.",
        "A per-account result table shows at the bottom while it runs and afterwards."
      ],
      buttons: [
        ["Refresh status", "Reads arena status, attempts and PVP points from the game."],
        ["Start PVP", "Starts PVP on the selected accounts."],
        ["Stop", "Stops PVP."]
      ],
      rules: [
        "The accounts held as partners of the main accounts no longer wait for every main to finish: when only the time their own matches need is left before the arena closes (06:00 / 18:00 TR; 5 min a match + 4 min margin), they start their own matches.",
        "Each account loops “find a match → let it end → find again”. The accounts run side by side; one stopping never stops the others.",
        "Main accounts meet my own accounts (switch, on by default): main accounts (every role but Dummy, Harcayıcı and Müşteri) try to meet one of our own weak accounts in each match. A Dummy first, a Harcayıcı without alliance when no Dummy fits, enters the queue and the main right after it; the game pairs the two (one pair at a time, the closest MMR / in Go-up the same league). When they do not meet in a few seconds the partner leaves the queue and the next kind is tried; with no fitting account the main plays as before. The partner Dummy's Auto Play stops meanwhile and starts again afterwards; possible partners in the same run play their own matches after the mains (status “Waiting for the main accounts”). “Vs our accounts” in the result table shows how many matches were played against our own accounts. When no partner is free or the line takes over 10 seconds, the main account searches a normal match without waiting.", // @strip(match)
        "The arena opens every day at 05:00 and 17:00 (TR). If it is closed or closes, that account stops with “PVP is not active right now”.",
        "Attempts reset every day at 19:10. The “Today” column shows the points gained since 19:10.",
        "If the arena is closed when the daily PVP starts, Auto Play is not stopped; PVP starts the moment the arena opens. If it does not open within 3 hours, that day's PVP is skipped.", // @strip(basic)
        "If an account is already in a match, that match ends first."
      ],
      tips: ["League names (Rookie III … GOAT) follow the game's point bands."],
      problems: [
        ["The screen went white during PVP with many accounts", "This is fixed: the window is no longer updated that often. If the window still crashes it is reloaded by itself, PVP goes on and Activity gets an “app window crashed” entry."]
      ]
    },
    {
      id: "tower", icon: "🗼", name: "Tower",
      what: "Plays the Challenger, Threat and Rival towers floor by floor on the selected accounts. The towers go back to floor 1 every Sunday at 19:10 (TR).",
      steps: [
        "Select the accounts.",
        "Set the “Losses in a row” limit at the top (default 2).",
        "Press “Start Tower”. Auto Play stops and starts again when the tower is over."
      ],
      buttons: [
        ["Start Tower", "Starts on the selected accounts."],
        ["Stop selected / Stop all", "Stops only the ticked accounts or all of them."],
        ["Losses in a row", "After how many losses on the same floor a tower is given up (at least 1); the last number is remembered."]
      ],
      rules: [
        "The lowest floor of every tower is played first, then the next floors.",
        "When the losses-in-a-row limit is reached on one floor, that tower is given up; when all three are done or given up, the account stops.",
        "Over the salary cap: that account stops with a warning."
      ],
      tips: ["The last-run table shows wins / losses and the floor reached per tower."],
      problems: []
    },
    {
      id: "daily", icon: "📅", name: "Daily",
      what: "All daily modes on one page, in tabs: Go-up, Professional, Daily Boss, Elite Ascent, Secret Arena, Big 3 (Magic Team), Props, Daily Quiz, Cheer, Chat and Daily Slot. All of them run without a browser.",
      steps: [
        "Choose a tab at the top.",
        "Select the accounts and press the tab's Start button.",
        "The “How does it work?” box under each tab explains the mode's rules."
      ],
      buttons: [
        ["Reset the progress of the selected accounts","The button under the table. On Elite Ascent the selected accounts go back to floor 1; on Professional the conference choice and a new 82-game season start over (in the playoffs the playoffs are reset first). It asks “Are you sure?” with the list of accounts first, and runs on all selected accounts at once. It cannot be undone and is off while that mode runs."],
        ["Last 3 days W / L and select by losses","The column in the Elite Ascent table counts the matches each account won / lost in the last 3 game days (today included; the day turns at 19:00 TR), whoever started them: the tab, Batch Start or a schedule. The “In the last 3 days [N] or more losses: select those accounts” button under the table (N: 1-6, remembered) selects the accounts with that many losses or more; use the selection with the reset and start buttons."],
        ["Run in order", "Every account does the ticked systems from top to bottom; an account that finished a system goes on to its next one without waiting for the others, so several systems can run at once and each row shows how many accounts are done. The “Accounts” button of a row picks a list of its own for that system (e.g. Quiz and Slot on every account, some match modes on 20–30); systems showing “Shared” use the shared choice at the bottom, “Use the shared list” drops its own list. Auto Play starts again when the account’s last system is over."],
        ["Daily Slot", "The daily slot of the Daily Sign-in window (1 spin a day, 3 prizes). “Check status” shows, signing in to no account, whether each account spun today and, if it did, the 3 prizes it won (accounts you spun yourself in the game too). “Spin all” spins the slot on the chosen accounts that have not spun: it uses the account's open connection in the app, spins after the match when Auto Play is in one, otherwise it signs in. Today's prize totals show at the top, the prize pool with its chances at the bottom."],
        ["Go-up · meeting my own accounts", "As in PVP: main accounts try to meet a Dummy or a Harcayıcı without alliance of their league (else one league lower) in each match; the “Main accounts meet my own accounts” switch on the Go-up tab turns both on and off. The league is read from the last Go-up result."], // @strip(match)
        ["Go-up", "The selected accounts queue and play point matches until their 2 daily attempts are used; “All at once” or “One by one” (wait between accounts). League, season and total points are in the table. When the game does not answer for a while, an account keeps its queue place and waits, restarts with growing pauses if needed and is tried once more at the end of the run; an error is written only after that last try. A search with no opponent in 30 minutes is cancelled."],
        ["Professional", "Plays season and playoff matches until the daily attempts are used; then a Props refresh is made with the match card (at most 2 a day). In the Hall of Fame the opponent is picked automatically by default: it starts with the weakest team not beaten yet (offense + defense) and moves to a stronger one after each win; you can also pick one by hand on the row. In the Honor Way and Legacy Way the game fixes the order and they are played in turn. On a playoff champion “Start Hall of Fame” opens the new season. An account that did not make the playoffs or was eliminated in them stops and the page shows “These accounts were eliminated in the playoffs”; with Yes only those accounts get their season reset and Professional starts."],
        ["Daily Boss", "Each account plays its 2 daily attempts against the chosen boss; a boss above the account's level cannot be chosen. “Apply to all” picks the strongest suitable boss for every account."],
        ["Elite Ascent", "Each account plays the bot on its floor and moves up on a win; 2 free attempts a day."],
        ["Secret Arena", "The weekly 10-stage ladder (Lv 30+, 2-hour clock from the first match). Pick a starting difficulty per account (Normal / Strong / X Team; the lowest if none) with an apply-to-selected / all helper. The stage is read from the game after every match (a win can skip two stages). Losses in a row (default 2) lower the difficulty one level and reset the counter; at the lowest difficulty the account keeps playing and stops at the stop limit (default 3). A win resets the counter. Both numbers are editable and remembered. An account stops when stage 10 is done or the limit is reached; Lv 30 under and finished weekly runs are skipped with the reason shown. Loot on stages 4 / 7 / 10 is paid by the game. On Start an account doing another job is not cut off but queued (\"Queued: after …\" in the table): an Auto Play account starts no new match, when its current match is over Auto Play stops on it, Secret Arena starts, and Auto Play comes back as soon as that account's run is over; an account in another service (Daily Boss / Tower / PVP…) starts when that service is done with it. Every account starts the moment it is free, never waiting for the others. With Secret Arena on in Rotation the matches are rotated (also the ones you start by hand). Also a step of Run in order."],
        ["Big 3 (Magic Team)", "A level 15 trio active in the Office beats the MIAMI and PHILADELPHIA bots and the prize is claimed by itself."], // @strip(match)
        //@only(match) ["Big 3 (Magic Team)", "Level 15 accounts with an active trio in the game beat the MIAMI and PHILADELPHIA bots and the prize is claimed by itself."],
        ["Props", "At halftime fills the stamina of the starting five with water bottles: a +30 at 75 or below, a +10 from 76 to 94; it stops at 95. Example: a player at 15 gets 3 × +30, one at 55 gets +30 then +10. Two settings (Daily → Props): with \"Use the +50 ones\" a +50 goes to a player missing 45+; with \"Use the Functional ones\" the team drinks (Functional Drink +25 / +50 / +75, one press for the whole team) join the plan and the cheapest plan in the game's shop prices is chosen."],
        ["Props · bulk", "Tick accounts on the left (or “Select all”); “Use on selected” starts props on all of them at once; “Stop selected” stops the running ones."],
        ["Daily Quiz", "Every account's quiz shows on its card at the same time; known questions are answered automatically, you answer new ones (random after 8–9 s)."],
        ["Cheer", "Pick one or more target accounts and the accounts that cheer. The cheering accounts take turns over the targets (one to this, one to that); each target gets cheers once the 2nd half (quarter 3) starts, and none once its morale reaches 200. One cheer per account per match, about 3 a day."],
        ["Rotation","In every match mode except Auto Play (Tournament, Daily Boss, Tower, Professional, Go-up, Elite Ascent, Big 3 Magic Team, PVP, Secret Arena, OTS) substitutes the players by your plan, uses the timeouts and switches tactics against the opponent. Each mode is switched on or off on its own (all on by default, OTS off); the role buttons next to each mode choose which account roles rotate in that mode (the Dummy role is off by default). The “Matches handled now” table shows the score, quarter and the number of substitutions / timeouts / tactic changes; “Stop for this match” leaves only that match."], // @strip(basic)
        ["Chat", "Writes the message list in order to the global chat, each message by its own account, at least 11 s apart; a number of loops or endless."]
      ],
      rules: [
        "PVP Arena and Tower are tabs of Daily tasks now (no longer separate in the menu).",
        "These modes stop Auto Play on their accounts first and start it again afterwards.",
        "Paid attempts, tickets, the Go-up shop, the Cheer item in the bag and megaphones are never used.",
        "Big 3 and Daily Boss matches count against the daily PK limit.",
        "Every new question you answer in the Quiz is learned for good; even a factory reset keeps it.",
        "A Chat message is at most 50 characters, with at least 11 seconds between messages (the game's limit).",
        "Props does nothing in the 3rd or 4th quarter (halftime has passed); in the 1st or 2nd quarter it waits for halftime.",
        "Elite Ascent and Props need a sign-in; the account is signed out wherever else it is open.",
        "Rotation mode (Mode 1 / Mode 2, the button on the rotation panel; the last choice stays): Mode 2 · Fixed times — the aces go out one by one, most tired first, from 2.5 minutes into quarter 2 (each once) and come back one by one in the last 5 minutes of quarter 3; a timeout called then brings them back during the timeout. Timeouts, tactics, props and the Q4 safety net are the same in both modes. The rest is about Mode 1 · Planned.", // @strip(basic)
        "Rotation: there is no fixed time. On every update the rest of the match is worked out for each ace: is a bigger final margin expected if the ace rests now and comes back at the best moment, or if he stays on? It uses a scoring model taken from recorded live matches: the points a team scores per minute follow the power ratio (our offense / their defense), and tiredness costs points on top of that (each point the five on court are below 70 on average takes ~1 % of the offense, tired defenders give the opponent points; when we are far stronger the effect is half). So the aces of a team with very strong equipment, whose shown power hardly falls with stamina, also rest briefly when tired. An ace never goes out above 80 stamina; the substitution that gains most goes first (about 6 s between substitutions), an ace rests at most 2 times in a match, and on a tie the ace stays on / comes back early. How much the shown power falls with stamina and how fast each player tires are learned from the match itself and ready for the next match.", // @strip(basic)
        "Rotation: a bench player goes to the slot that fits his position best (an SG/SF to the SF slot, a PF/C to the C slot). Aces always come back to the slot they started in. The starting five always finishes the match.", // @strip(basic)
        "Rotation: never a timeout in the first half (props are given at halftime, so a first-half +5 would be lost). From quarter 3 a timeout is called when everyone on the court and every ace resting on the bench is at 95 or less (at least 15 s between timeouts); the plan's substitutions of that moment are made inside it. If an ace is still on the bench late in quarter 4 the aces come back one at a time, early enough for all of them.", // @strip(basic)
        "Rotation tactics: at the start of the match and every time the opponent changes a tactic, whatever the score, the defense is switched at once to the one that beats their offense and the offense to the one that beats their defense. The opponent's tactics are read from the match data (the game page does not have to be open). The counter is, among the tactics that beat theirs, the one you have at the highest level (Coach). Once countered, nothing changes again until the opponent changes that tactic; if you are already on a counter, it is left alone. Fouls are not taken into account.", // @strip(basic)
        "Rotation follows the match on a connection of its own; it opens no browser and leaves Auto Play's own PK matches alone." // @strip(basic)
      ],
      tips: [
        "“Game chat” on the Chat tab shows the global chat; your own accounts' messages are orange.",
        "The time spent in the Go-up queue and in the match is shown live."
      ],
      problems: []
    },
    {
      id: "office", icon: "🏢", name: "Office",
      what: "The two systems of the game's Office building: Coach (strategy training) and Big Three (trios of NBA teams, Super Big 3). Tickets are never spent.",
      steps: [
        "Press “Read status” to read the coach, Master cards, daily attempts and trios of every account.",
        "Start a training with “Run now” on an account, or tick “Auto”: the app does the same every 10 minutes."
      ],
      buttons: [
        ["Inspect coaches", "The 8 coaches, their strategies and levels, and which tactic beats which. A coach is chosen only with “Choose this coach” and a confirmation; the first coach is free, changing costs 1 Change Coach Card."],
        ["Run now (Coach)", "Collects the finished training; starts a new 3-hour training when a free attempt, a Master card and a strategy to train are there."],
        ["Tactics tab · Swap maxed on selected", "A tactic stops gaining XP from matches at 4000 XP (SUPERFINE). For each selected account whose ACTIVE offense / defense tactic is maxed, it switches to the learned, non-maxed tactic of the same side with the highest XP (the one that maxes soonest). If every tactic of that side is maxed, it switches to the chosen coach's own tactic and stays there. Tactics still gaining XP are not touched. “Auto” ticks: those accounts are checked every 6 hours (read requests only; nobody is signed out). A side with no tactic selected at all (new accounts) gets its first tactic: Outside Shoot (offense) / Combination Defense (defense); if missing, the first learned tactic of that side (warning logged). One summary line goes to Activity."],
        ["Run now (Big Three)", "Collects the finished training and starts a new 3-hour one if an attempt is left."],
        ["+Offense / +Defense", "Spends the bonus points of a level-up."],
        ["Activate / Turn off", "Turns the Big3 bonus on in matches; the trio must be active for Magic Team matches."],
        ["Super Big 3", "Pick 3 players from your roster to make your own trio. Changing the trio resets all its progress (it asks first)."],
        ["Big 3 automatic · Scan teams / Activate", "An account with a league trio (a Big 3 fit for the Magic Team) gets that one; otherwise its existing Super Big 3 (never rebuilt); without one, a new Super Big 3 of its 3 best starters. Then it is activated. Only the selected accounts that are not ready are changed."],
        ["Big 3 automatic · Train automatically", "On by default. While the app is open, on every account with an active Big 3 it claims the training when its time is over, puts the bonus point and starts a new one when one of the 3 free daily attempts is left; it stops at level 10 on a Super Big 3 and 15 on a Magic trio (the Magic trio reaches 20 through its match mode) and waits for 19:10 when the attempts are used. Nothing else is paused."],
        ["Big 3 automatic · Bonus", "Offense, Defense or Split per account (Offense by default). With Split you type any amounts (e.g. 5-5, 15-5, 18-2); once reached, further points wait. When the given points are over the new choice they are reset (free) and handed out again. Broken looks only at the active trio."],
        ["Alliance tab", "On opening, the alliances with our accounts are read once without signing in; every alliance is a sub-tab with its name. At the top: members / capacity (e.g. 30/50). Opening an alliance tab reads the TK of our accounts in it at once. Refresh reads again; there is no continuous scanning."],
        ["Alliance · Donate", "Every row takes its own amount; “Common amount” + “Apply to all” writes the same amount on the ticked rows; Select all / Clear all. The confirmation shows the total; at most 200 accounts at once. At least 100 TK, an account without enough TK is skipped; the day's first donation gives +5 contribution and +3 alliance points. An account donated by hand is not donated again by the daily routine that day."],
        ["Alliance · Buildings / Upgrade", "Administrative Center (member capacity), Skyscraper (salary cap), Equipment Center (equipment upgrade rate), Strategy Center (strategy XP per match); level, effect, the next level's cost (5000×n funds + 1000×n contribution from the alliance), alliance funds. The game lets only the leader upgrade: when the leader is ours it is done with that account after a confirmation, otherwise they are only shown. The building at the highest level cannot go up before the others catch up."],
        ["Alliance · Join requests", "When one of our accounts is Leader, Deputy Leader or Council the requests are read with it: Accept / Reject and Accept all / Reject all with a confirmation. Accept all goes one by one with a short gap and stops when the alliance is full."],
        ["Alliance points", "Reads only when opened and on Refresh: every account, its alliance, alliance points (MP, the alliance shop money) and contribution points; grouped, with a total. The game shows these points only to alliance members (one read per alliance); an account outside an alliance cannot be read."], ["Tasks · Start", "Finishes the alliance task Sign Free Agent on the chosen accounts (only accounts in an alliance with the task still open can be chosen; Select open ones ticks them all). The account signs the cheapest player its TK covers from its own Scout, else from a friend's Scout, and fires him at once (a friend's Scout signs only in the last 10 minutes before it resets; waited up to 20 min). An account under 50 TK fails. With a full roster a bench player (never a salary-1 player) has its equipment and skills taken off and is listed at 999,999 TIX, then taken back and dressed again when it is over. 10 accounts at once; the account's Auto Play starts again when it is over. The reward is claimed by the usual task claim."],
      ],
      rules: [
        "Big 3 tab: \"Scan teams\", then \"Rebuild broken\": Super Big 3s whose players left the roster are rebuilt with the 3 best starters (the game resets their level and bonuses).",
        "The coach has 2 free trainings a day; more, intense training and finishing early need tickets, which the app never uses.",
        "A coach training starts only when BOTH strategies of the coach are SUPERFINE (4000 XP) or above (the game's rule); with one below it is not tried and no Master card is spent.",
        "After level 15 a Big3 trio can train up to 20 with the Daily → Big 3 prize; the automatic Big 3 training starts these trainings by itself, one after the other as each one ends."
      ],
      tips: [], problems: []
    },
    // @strip-begin(basic,match)
    {
      id: "autobuy", icon: "🛒", name: "Auto Buy",
      what: "Keeps searching the Trading Hall for the players on the watch list and buys a listing that meets every condition with the first account in priority order that can pay. A bought player is put on the market at 9,999,999 TIX right away; you give the real price later.",
      steps: [
        "Add the players to watch with “Add player” (or in bulk from the Players page).",
        "For each player enter Salary ≤, Price ≤ and the currency (APK / TIX); choose how many to buy (unlimited by default).",
        "Set the account priority (1, 2, 3…): press and drag a row. Accounts with less than 20 APK and 20 TIX are not listed and do not buy.",
        "Press “Start Auto Buy”.",
        "List the bought players again at your price in “Bought players”."
      ],
      buttons: [
        ["Search the list","Filters the watch list by player name or team."],
        ["Salary range / Price ≤ / APK-TIX", "A listing is bought only if all hold (Price ≤ 20 APK never buys a 21 APK listing). An empty lower salary limit counts as 0."],
        ["+ Salary range", "Adds a new salary range with its own price and quantity for the same player. Example: Jokic up to 40 APK at salary 0–2318, up to 25 APK at 2319–2347. A new range starts one above the previous one; add as many as you like. An overlapping range shows a red warning. The player is searched once per scan and a listing is compared with the price of the range its salary falls in."],
        ["Count", "How many of each player to buy; ↺ resets the counter."],
        ["Account priority", "When an account runs out of money, or already has the player, the next one is used."],
        ["Update price", "Takes the bought player off the market and lists it at your price."]
      ],
      rules: [
        "Auto Buy scans without signing in and can run next to the other automations. It signs in on an account only to buy or change a price.",
        "Meanwhile Auto Play and Tower on that account are paused and started again afterwards. If Auto Trade is not on that account right now, it only waits for that account and keeps running.",
        "When no account can pay the lowest price on the list, Auto Buy stops and says the funds are not enough.",
        "Auto Buy does not start until Salary ≤ and Price ≤ are filled for every active player.",
        "When no account can buy a listing it found (already owned / not enough funds), a warning window opens on any page and a sound plays; the listing goes to the “Not bought” table (newest on top; Clear or the row's Remove deletes it, it is cleared when the app closes).",
        "Auto Buy does its own searches; it does not change the Trading Hall table. The Trading Hall is updated by its own scan (by hand or Auto scan)."
      ],
      tips: ["If a bought player is already in the roster, the “Already owned” method is used by itself."],
      problems: []
    },
    // @strip-end
    {
      id: "tournament", icon: "🏆", name: "Tournament",
      what: "Registers the selected accounts to the day's tournament for their level. When today's registration is closed it waits for the next one.",
      steps: ["Select the accounts.", "Press “Join Tournaments”.", "The last run report shows who registered and why the others did not."],
      buttons: [["Join Tournaments", "Starts registration."], ["Reload list", "Reads the tournaments again."],
        ["Level check tab", "Shows with a warning the accounts whose level went past the tournament they registered for (they lose 25-0 when it starts). When an account of ours fits that tournament and is not in it, the wrong one leaves and the fitting one registers at once; with too few fitting accounts the rest stay registered. “Check” only shows; “Check and swap” and the automatic check (every 30 minutes, on by default) also swap."], // @strip(basic)
        ["Last run report", "A one-row table: Total accounts · Already in all · Registered · Tournament full · Level too low (and Other when there was an error or a stop). Click a number that is not zero to see those accounts in a small window; click anywhere else or Close to close it."],
        ["Tournaments joined", "Under the report every tournament is listed with how many accounts registered; click the number to see the accounts."],
        ["Live tab","While the tournament runs, every account of yours in one table that updates by itself: still in or knocked out in which round, the current opponent, the live score and quarter. Click a row to open every match from round 1: the opponent and the score (green won, red lost); earlier rounds show even when the app was opened later. The banner on top shows the time to the next round, how many of ours are still in, the total reward our accounts that went through have won so far and our games that ended 25-0; the level range follows the tournament name. Who is out comes from the tournament's own list: an account that won 25-0 because the opponent was over the level band shows as still in and its Auto Play does not start. “Props on the ticked” works like Props in Daily tasks; with rotation on only the starting five get props and the aces go back on court before halftime. The box in the Rotation column switches that account's tournament rotation on / off (all on by default), × stops it for this match only."], // @strip(basic)
        ["Automatic accounts","The Auto Play of the accounts you pick stops by itself every day at 14:54 (TR) and their tournament matches get the rotation. Once an account is knocked out, or when the tournament ends, Auto Play starts again. The accounts you do not pick are left alone."], // @strip(basic)
        ["OTS tab","OTS (Occupy The Stadium) alliance war: one round a day Thursday–Sunday, 16:00–16:30 (TR; times are shown in the PC's own time zone). The “OTS automatic” switch (on by default, remembered) turns the app's own weekly schedule on / off; the Daily Plan is not changed. ~15 and ~10 min before a round the alliances and their members are read once; only our accounts whose alliance is seated in that round take part. ~6 min before, only these accounts stop their other jobs (Auto Play and their Daily Boss / Elite Ascent / Professional / Magic Team / Secret Arena / Tower rows); the tournament is never touched. When the round starts all of them queue at once, each one queues again the moment its own duel and cooldown are over, until the last seconds. 5 min after the end every stopped account gets its job back. The table lists only the accounts taking part: alliance, matches · W · L and the live state (queued / in a duel / cooldown). Below it the alliance war of the round: points and the winner; underlined alliances are ours, a click opens our accounts in it. The “Ranking” sub-tab shows the power and rank of an alliance one of our accounts leads, ranks 28–32 and the power still missing for the last seat / rank 30 (read only when opened or on Refresh). At most 200 accounts at once."]], // @strip(basic)
        //@only(basic) ],
      rules: [
        "Tournament days: Monday APK · Tuesday Materials · Wednesday Stone · Thursday Star · Friday Exclusive · Saturday TK · Sunday Ticket; all at 15:00 (TR).",
        "When the daily tournament line in Auto Play is on, registration is done every day by itself.",
        "The tournament rotation works only on the accounts picked in “Automatic accounts” and while the Tournament mode is on." // @strip(basic)
      ],
      tips: ["Tables show the tournament's name; the level range is in the Lv column."],
      problems: []
    },
    // @strip-begin(match)
    {
      id: "tktransfer", icon: "💸", name: "TK Transfer",
      what: "Moves TK from side accounts to the main account: Main buys the sides' APK listings on the market, gives the players back in a trade (the side pays their salary sum in TK) and the side lists them again at the same price.",
      steps: [
        "First open APK listings on the side accounts (you open the first listings).",
        "Choose the main account and the side accounts.",
        "Enter the minimum salary (0–2500), the maximum APK (at least 20) and the TK to move.",
        "Press “Start” and follow the moved TK in the report."
      ],
      buttons: [["Start", "Stops by itself when the target is passed, APK runs out or no usable listing is left. When no usable listing is left, it writes why, in numbers: under the minimum price, over the APK price, or a player main already has (with the player's name). A second copy of a player main has is never bought."], ["Stop", "Stops halfway; the TK moved so far is in the report."]],
      rules: [
        "Pause / Resume: while running, “Pause” lets the job finish its current step (in TK: the round of buy + trade back + relist) and wait, never half done; “Resume” goes on from there. In the loop both pause together. A job that was stopped, failed, ran out of APK or was left unfinished by the app closing gets a “Continue” button: it goes on with the same settings and the same target, the TK moved so far (in the loop the rounds and the total) counts. In the APK transfer “Continue” starts again with the same settings; the waiting sales are claimed first, nothing already moved is moved twice.",
        "Sides that have 17\u201359 APK left sell first (the one closest to 60 first); once a side passes 60 APK the next 17\u201359 side follows. When none is left, the side in use is kept until its TK or listings run out, then the next side with the most TK. The last listing a side's TK cannot trade back for is bought too: the player is traded to the chosen side with no usable listing and the most TK (with room, without that player, enough TK) and listed there at the same price. At most 5 players are bought from one side at a time.",
        "The sides' TK and listings are read in bulk without signing in; only the side being used signs in. Auto Play stops only on that account, until the run is done with it (not on every side).",
        "A trade the game refuses with a temporary error is tried 6 times with growing waits; when the players have left main the trade counts as done.",
        "Only the players it bought are listed again, at the same price.",
        "A player main already owns and a second copy of one player are never bought.",
        "With “Loop with the APK transfer” on (one target account): first the APK transfer (with the APK / TIX tab’s settings, receiver = the target account), then the TK transfer; this repeats until the TK moved in all rounds together reaches “TK to transfer in all”. Each TK round asks only what is still missing. It stops when no usable listing is left on the sides, when a round moves neither APK nor TK, or on an error. The page shows a table of the rounds (APK and TK moved)."
      ],
      tips: [], problems: []
    },
    // @strip-end
    // @strip-begin(match)
    {
      id: "apktransfer", icon: "🎟️", name: "APK / TIX Transfer",
      what: "Collects the APK, the TIX or both of the chosen accounts on one account (main) through the market. It is the second tab of the TK Transfer page.",
      steps: [
        "Open the “APK / TIX Transfer” tab on the TK / APK Transfer page.",
        "Choose the accounts to use. Pick the account that collects the APK / TIX in “Account to receive” (main by default). With a customer picked, main's APK / TIX go to the customer too.",
        "Choose what to transfer (APK, TIX or both), enter the minimum APK / TIX and the highest salary of the players main signs (50 TK by default).",
        "Press “Start transfer”; follow the live status and then the report."
      ],
      buttons: [["APK / TIX main gets (limit)", "Optional. Enter e.g. 3250 for APK and main gets exactly 3250 APK after the fees (when it cannot be exact, the smallest amount over it). The accounts with the most give their whole balance, the last one only what is still missing (it keeps the rest), the other accounts are left out (“limit reached” in the report). Empty moves the whole balance. The Calculation shows what the limit moves beforehand."],["Calculation / Calculate","Shows at once how much APK / TIX the choices would move: eligible accounts, the total to send, the fee (the game keeps max(3, 5%) of each sale) and what reaches main. It starts from the balances in the app; “Calculate” reads every chosen account live at the same time and adds the pending sales. The per-account detail is in the table that opens."], ["Start transfer", "The balances, pending sales and rosters are read in bulk without signing in; only main, the accounts with sales to claim and the accounts that transfer sign in. Auto Play stops only on these and starts again at the end. After an error the players already listed are still bought and the sales claimed (nothing is left on the market). Main takes only as many players as its TK pays the salaries of; with none, no players come from other accounts."], ["Stop", "Stops halfway; the transfers so far and the balances are in the report."], ["Get them from all other accounts by trade when Scouts are not enough", "When on and main's Scout and its friends' Scouts are not enough, all other accounts (not only spenders; the chosen side accounts too) are opened in groups of up to 200 and trade cheap players from their own and their friends' Scouts to main. Accounts Auto Trade uses are skipped; the Auto Play of the helpers is stopped only while they help."], ["Turn the players that moved to the side accounts into cards", "Off by default. When on, just before the sales are claimed the players the side accounts bought are traded back to main, which turns them into star cards. Main needs enough TK for the salaries and a free roster place; the others stay on the side account. The choice is remembered."]],
      rules: [
        "Pause / Resume: while running, “Pause” lets the job finish its current step (in TK: the round of buy + trade back + relist) and wait, never half done; “Resume” goes on from there. In the loop both pause together. A job that was stopped, failed, ran out of APK or was left unfinished by the app closing gets a “Continue” button: it goes on with the same settings and the same target, the TK moved so far (in the loop the rounds and the total) counts. In the APK transfer “Continue” starts again with the same settings; the waiting sales are claimed first, nothing already moved is moved twice.",
        "First the sales of every chosen account are claimed (the claimed players show in the table at the bottom of the report), then the balances are read.",
        "An account under the minimum or with a full roster is not eligible and is skipped; while choosing you see how many are eligible with the current balances.",
        "For every eligible account a cheap player of main is listed for the whole balance of that account. Which account buys which listing is fixed in advance; accounts with the same balance never mix up.",
        "The cheap players come from: main's own Scout (Callback is never used), the Scouts of main's friends, then all other accounts (spenders first; they sign from their own and their friends' Scouts and trade them to main). Before, only spenders that were not chosen as sides helped, so when all of them were sides nobody helped.",
        "Main lists every player right away, so its roster never fills up; 20 accounts can be transferred too. Main needs at least 1 free place.",
        "All accounts buy their own listing at the same time; before buying, the listing is checked: main's, the right player, the right price. Then main claims the sales.",
        "The game keeps max(3, 5%) of every sale. “To main” and “Fee” in the report are the real numbers the game gave; the sum sent is not what main gets.",
        "Players with a role on the Cards page (Card, Sellable, Stock…) are never used for this.",
        "The cheap players stay on the accounts that bought them (with the card option on they are traded back to main and turned into cards). A listing nobody bought is taken off the market again.",
        "Your values are remembered for next time."
      ],
      tips: ["Report: at the top the net amount main got per currency, what was sent and the total fee; below, every account's balance before → after, every transfer's player and source, and at the bottom the sales claimed at the start."],
      problems: [["“No player found”", "No player under the salary limit is left in the Scouts and on the spenders. Raise the limit a little or try again when the Scouts refresh."], ["“Main roster is full”", "Free at least 1 place on main and start again."]]
    },
    // @strip-end
    {
      id: "scout", icon: "🔍", name: "Scout",
      what: "Shows the Scout list of an account with price, role and card status. You can sign players here.",
      steps: ["Choose the account and press “Open Scout”.", "Look through the list and press “Sign” on the player you want."],
      buttons: [["Open / Close Scout", "Loads or closes the list."], ["Call Back", "Refreshes the list (limited per day)."], ["Sign", "Signs the player to the account."]],
      rules: [
        "Secret player: the game shows only its price. With the values of the day that price names one player (all values over 1000 TK are different); the app treats the secret as that player, signs it by its role and the card shows “Secret · by its price”. When the price names nobody, Auto Trade signs it anyway and fires it when the revealed player is of no use. The 5% salary cut on a secret comes by chance on any level (seen on a level 16 account), so the account that sees a secret signs it itself, even a Stok one, whatever its level.",
        "The list is read without signing in. Sign and Call Back connect as the account; if it is open elsewhere it is signed out there.",
        "Cards and roles match by the game's player id, not by similar names.",
        "The counter at the top right shows when Scout refreshes by itself."
      ],
      tips: ["Players signed by Auto Trade show as “Signed”."],
      problems: []
    },
    {
      id: "players", icon: "📈", name: "Players",
      what: "Every player of the game: team, rating, position, value, Base and today's value change (green up, red down).",
      steps: ["Filter for the players you look for.", "Give roles with “Edit roles” if needed (shared with Cards)."],
      buttons: [
        ["Filters", "Name, team, position, role, rating and distance from Base."],
        ["Edit roles", "Gives roles like Card / Sellable / Stock."],
        ["Refresh", "Reads the list now."]
        ,["My rosters tab", "Shows the starters and bench of every account in one list. “Read rosters” reads them without signing in (game tabs are not touched). Filter by account, account role, Starting 5 / Bench, team, position, rating, value, Base, role, health and kind (normal / X / temporary)."]
      ],
      rules: [
        "Value prediction is now a tab of the Players page.",
        "Values change every day at 11:00; the list is renewed at 11:05 (or right away when the game says the update is done). A scan by hand during the day keeps the day's rises and falls.",
        "The number in brackets next to Base is how many of that player there are in the game (the Owners count on the game's player card). It is read after the list on Refresh and at 11:05; a player that could not be read keeps its old number.",
        "The orange BASE badge means the value is at Base. The “At / under Base” part uses the same rule.",
        "The row's “+ Auto Buy” adds the player to the Auto Buy list; once it is there the button turns into “× Auto Buy” and takes it off. “+ Scouting / × Scouting” does the same for the Scout Hunter list." // @strip(basic,match)
        //@only(match) "The row's “+ Scouting” adds the player to the Scout Hunter list; once it is there the button turns into “× Scouting” and takes it off."
      ],
      tips: ["A red + after a name means injured, an orange + a short injury; hover it for the return date."],
      problems: []
    },
    {
      id: "valuepredict", icon: "🔮", name: "Value Prediction",
      what: "Predicts the next value change of the players from the NBA games. The game ranks players by offense + defense and the value follows that rank.",
      steps: ["Open the page; the prediction renews itself every 30 minutes.", "Press “Update now” to renew it right away.", "After values change, “Prediction vs actual” shows how close it was."],
      buttons: [
        ["Update now", "Reads newly finished NBA games and renews the prediction."],
        ["Role column", "Gives the Cards roles here too."],
        ["Prediction vs actual", "The earlier prediction next to the actual change, with the average error and how often the direction was right."]
      ],
      rules: [
        "The game starts moving a player's value once he has played 5 games this season; the Games column is his own game count.",
        "An update recomputes only the players who played in games finished before 11:00 and have at least 5 games; the others move only by rank.",
        "A player listed “Out” on the ESPN injury list is taken to miss a game not played yet.",
        "Offense / defense move at most this much per update (since 2026-11-16): S+ 3 % of the value, S 4 %, S- 5 %; A+ 12, A 14, A- 16, B+ 18, B 20, B- 22; C+ 8 %, C 8 %, C- 9 %, D+ 10 %, D 10 %, D- 12 % (shares at least 5).",
        "The new level comes from the player's last 5 games (points, rebounds, assists, steals, blocks, turnovers, fouls, shooting percentages) and his current offense / defense. The formula is learned again after every update from the moves below the cap (when the new one is better). The NBA data comes from ESPN's public data."
      ],
      tips: [], problems: []
    },
    {
      id: "draft", icon: "🎯", name: "Draft",
      what: "Watches the live draft rooms and shows which account can join which room; you make the picks. Every pool player shows price, salary, Base, roles and card status.",
      steps: ["Press “Join” next to the account in a room it may join.", "When it is your turn the app comes to the front; pick with “Pick for …” (within 30 seconds).", "After the draft put the drafted players on the market with “List selected”."],
      buttons: [
        ["Settings tab", "Decides where a player picked by Automatic Draft goes: roles routed Side → Main are given to Main and made into cards, roles routed Main → Side go to a Harcayıcı and are listed at the Pricing price (Stok always Main → Side). Harcayıcı TK floor: a Harcayıcı that would drop below this TK after taking the player is skipped for the next one. These are the same as the Roles and the Harcayıcı TK floor of the Auto Trade form; changing one changes the other."], // @strip(match)
        //@only(match) ["Settings tab", "Decides where a player picked by Automatic Draft goes: roles routed Side → Main are given to Main and made into cards, roles routed Main → Side go to a Harcayıcı and are listed at the Pricing price (Stok always Main → Side). Harcayıcı TK floor: a Harcayıcı that would drop below this TK after taking the player is skipped for the next one."],
        ["Take the cheapest when none is at the price (Auto Draft · Dummy)", "On the Dummy accounts' own path: on (default), a Dummy takes the cheapest player for cards when none is left at the price. Off, it takes nothing; no 50 TK players."], ["Join", "Puts the account into that room."], ["Pick for …", "Picks the player when it is that account's turn."], ["Price / Roles header", "Sorts the pool by price or by role."], ["List selected", "Puts drafted players on the market."], ["Fire / Fire all", "Fires the player (or all of that account's listed ones) in the game; you are asked first."], ["To cards / Selected to cards", "Gives the players to the main account in a trade room (main gives nothing back), then turns them into star cards on main. A draft of main itself is only turned into cards."]],
      rules: ["Auto Draft: Draft never takes a player the account already has (the Already-owned method is not used in draft). For a role player every account of ours in the room already has, one more account that does not have him joins the room.", "Once in a room you stay until the draft ends; attempts are read again afterwards. With “Use one attempt each” on, every chosen account joins one room only and is left alone after that draft.", "A player put on the market leaves the list.", "The game sells, trades away and fires only bench players and keeps at least 5 in the roster. When a picked player lands in the starting five of an account that had only 4, a bench player takes his slot first; with nobody on the bench the cheapest Scout player the account can pay is signed and stays (the roster is at 5 again). A refused listing is tried again every 30 s, on the Harcayıcı it went to.", "A fired player or one turned into a card leaves the list too.", "List prices come from the Auto Trade pricing (the player's own price, otherwise the Stok / Satılabilir default); change any of them.", "To cards while Auto Trade runs: when the account is one of Auto Trade's accounts the players are handed to Auto Trade, which takes them to main and makes cards. Otherwise, while Auto Trade uses the account or main, the player waits with the \"After Auto Trade\" tag and becomes a card by itself once they are free. Fire works the same way: on one of Auto Trade's accounts Auto Trade fires over its own connection; otherwise, while Auto Trade uses the account, the player waits with the \"To be fired\" tag and is fired once the account is free.", "The app comes to the front when it is an account's turn; not again for an account that has already picked in that draft."], // @strip(match)
      //@only(match) rules: ["Auto Draft: Draft never takes a player the account already has (the Already-owned method is not used in draft). For a role player every account of ours in the room already has, one more account that does not have him joins the room.", "Once in a room you stay until the draft ends; attempts are read again afterwards. With “Use one attempt each” on, every chosen account joins one room only and is left alone after that draft.", "A player put on the market leaves the list.", "The game sells, trades away and fires only bench players and keeps at least 5 in the roster. When a picked player lands in the starting five of an account that had only 4, a bench player takes his slot first; with nobody on the bench the cheapest Scout player the account can pay is signed and stays (the roster is at 5 again). A refused listing is tried again every 30 s, on the Harcayıcı it went to.", "A fired player or one turned into a card leaves the list too.", "List prices come from the Pricing tab of Scout Hunter (the player's own price, otherwise the Stok / Satılabilir default); change any of them.", "The app comes to the front when it is an account's turn; not again for an account that has already picked in that draft."],
      tips: [], problems: []
    },
    {
      id: "cards", icon: "🃏", name: "Cards",
      what: "The main account's Star Cards (teams, stars, card counts) and the place where players get their roles. The Synthesis and Activate tabs are here too.",
      steps: [
        "Press “Refresh” to scan the main account's cards.",
        "On the Player List tab select players and give Card / Sellable / Stock with “Bulk role” or the row's role button.",
        "If the “Players with a role that are not in the list” table shows under the list, check it and remove roles you do not need.",
        "On the Synthesis or Activate tab choose the levels and start."
      ],
      buttons: [
        ["Next level / Target stars (Teams)","Next level: on each team the players at the lowest stars and their cards toward the next star (the old view). Target stars: every player under the stars you choose (e.g. 3★) and its cards toward it (e.g. 4/16 → 3★); the missing ones show without making every team 2★ first. In this mode “Hide activatable” hides only players with a card at the target stars or above."],
        ["First 3 / All (Teams)","First 3: each team card shows 3 players; click the team to open all of them, click again to close. All: every team card shows every player."],
        ["Hide activatable (Teams)","Takes players that have at least one card above their stars (they surely rise when activated) off the “needed” list and count of the team cards. Example: a 3★ player with one 4★ or 5★ card is taken off; one whose cards are all 1–3★ stays. Turn it off to show them all again."],
        ["Refresh", "Scans the cards again; a player who changed team moves to the new team."],
        ["Add role / Bulk role", "Creates roles and gives them to the selected players. The Stok role is permanent in every edition: added by itself when missing (an old “Stok” role stays as it is), it cannot be deleted."],
        ["Reset card data", "Clears the scanned card data (roles stay)."],
        ["Pages (the bar at the bottom)", "Like the sheets of an Excel file: + adds a page, a double click renames it, × deletes it. Every page is the whole Cards page (Teams, Player List, Synthesis, Activate) with its own Main account, card scan, followed teams and synthesis / activation settings; pages can run at the same time (e.g. synthesis on Yozgat, Eithan and OdunSpor on separate pages at once). The roles are shared by every page. On the first page too the chosen account is only that page's account and does not change the app's Main account (none chosen = Main). The first page cannot be deleted; a page whose synthesis or activation runs must be stopped first, and a deleted page takes its card data with it. One account runs synthesis / activation on one page at a time (the game takes one synthesis every 5 s per account)."],
        ["Players with a role that are not in the list", "Players not seen in the last scan (no card left, or an old record) that still have a role. Auto Trade treats them by their roles. The × next to a role removes it, “Remove roles” removes them all. The table is hidden when there are none."], // @strip(match)
        //@only(match) ["Players with a role that are not in the list", "Players not seen in the last scan (no card left, or an old record) that still have a role. The × next to a role removes it, “Remove roles” removes them all. The table is hidden when there are none."],
        ["Synthesis · team players", "Combines 4 cards of the same player at the same level into the next level."],
        ["Synthesis · No Team", "Uses one card each of the 4 different No Team players with the most cards; success gives a random next-level card."],
        ["Count the cards of 5★ players as No Team", "When on (off by default), the 1–4★ cards of players activated to 5★ are used in the No Team synthesis too; those cards are of no use to that player any more. Stars come from the last Cards scan."],
        ["Customer synthesis · star limit", "Only in Customer › Cards › Synthesis: the box reads \"Count as No Team the cards of players at this star or more\" with 2★+ / 3★+ / 4★+ / 5★+ next to it (5★+ by default). E.g. the customer wanted every team at 4★: choose 4★+ and the remaining cards of the 4★ and 5★ players are combined like No Team cards. Your own Cards page stays at 5★."], // @strip(pro,basic,match)
        ["Estimated syntheses left", "The table on the Synthesis tab shows roughly how many more team and No Team syntheses each level (1★→2★ … 4★→5★) can make with the cards of the last Cards scan. Results are random, so the synthesis is played through several times and averaged: the order of Do both (No Team first, then team), success 100 / 75 / 50 / 25 %, a failure gives one card back, the card of a No Team synthesis counts as any of the game's players. X players are left out; the count-as-No-Team switch is taken into account."],
        ["ⓘ (5★ option)", "Hover or click to see the players this option includes: name, team and active star level."],
        ["Synthesis · levels", "1★→2★ … 4★→5★; unticked levels are skipped."],
        ["Fast synthesis", "On (default): syntheses go as close together as the game allows, one every 6 seconds; the cards are read while waiting for the next one, so every pick still comes from the current cards (about 2× the old speed). When the game says \"wait\", it waits and sends the same cards again. Off: the old slow way (8 s wait after every synthesis)."],
        ["Activate", "Activates cards player by player in the chosen stars, the highest first (the game's “activate all” is never used)."]
      ],
      rules: [
        "Auto Trade reads roles and teams from here.", // @strip(match)
        "Player teams come only from the game; teams are not set by hand.",
        "Synthesis never touches X players. On a failed synthesis one card comes back at the same level; the result is decided from the card inventory.",
        "Activate: the game always activates a player with its highest card, so a player whose highest card is in a star you did not choose is skipped."
      ],
      tips: ["In the synthesis summary green is successful, red is failed tries."],
      problems: [["Auto Trade signs a player that is not in the list", "Remove that player's role in the “Players with a role that are not in the list” table."]] // @strip(match)
    },
    // @strip-begin(basic)
    {
      id: "hunter", icon: "🎯", name: "Scout Hunter",
      what: "Runs without end like Auto Buy and pauses nothing. Finds the players of your list on the Scout of your accounts and their friends, signs them and lists them at once at the Auto Trade price.",
      steps: ["Add the players you want; tick \"Lv30+ account signs\" and set a quantity if you like (empty = no limit).","Press Start. Players without a price in Auto Trade's pricing are asked for (normal and 5% off).","Signed and listed players show in the table at the bottom with the Scout they came from; change their price there."],
      buttons: [
        ["Rating limit","In the Fill to 80 window “Rating (from)” and “Rating (to)” (D- … S+) can be chosen; empty = no limit. “Pull” leaves out the players outside this range. “Fill by rating” puts every player of the Players list in this range into the list without reading any account’s cards (the star column shows —); the list can still be edited and is kept."],
        ["Fill to 80","Choose an account and a star range (e.g. the main account, 3★–3★) and press “Pull”: that account’s star cards are read and its players at these stars come into the list. You can untick or remove players or add one from the search box; the list and its ticks are kept and do not change until you press “Pull” again. Type the target (80 by default, remembered) and press “Scan the markets and make the plan”: every account’s listings are scanned (customer accounts left out), each ticked player’s listings at 20–25 APK are counted and what is missing to the target goes into a NEW plan (count = bought + missing). The existing plans and their ticks are not touched."],
        ["Search the list","Filters the Players wanted list by player name (several names with commas). Tick all / Untick all act only on the players shown."],
        ["Give Main's signings to a side account","On by default. When Main signs a player, it is traded to a side account (spenders first, then the other sides; a full roster or one that has the player already is skipped) and that side lists it at the Auto Trade price. When the trade fails Main lists it itself."],
        ["Use the daily refreshes","Off by default. Turning it on asks which accounts may use it (with a Select all button). When a chosen account's own Scout has no player of the list, its free daily refresh renews the Scout and the new list is checked at once."],
        ["Use Callback items","Off by default. Turning it on asks which accounts may use it. On a chosen account a Callback item renews the Scout once the free refreshes are used up. The account spends its items one after another: every new Scout is read at once, with no player of the list the next item is used, with one it is signed first (or waits for the friend window) and that account stops spending. Refreshing runs apart from the scan, up to 200 accounts at once; when a friend Scout's window opens every refresh waits until that round is over."],
        ["Pricing tab","The same table as Auto Trade's “Auto Pricing”: default prices of the Sellable and Stock players, per player a normal and a 5%-off price, “Fire if not 5% off” and “Lv30+ only”. Scout Hunter and Anesthesia's “List on market” use these prices; the number of players without a price shows next to the tab. Changes are saved at once."],
        ["✎ (price)","Changes the player's normal and 5%-off price, with the “fire if not 5% off” option, right here. The price is written to Auto Trade's pricing; Auto Trade uses the same price."],
        ["Plans","There is one player list and it is the same in every plan; the ticks differ per plan. Scout Hunter signs only the ticked players of the active (selected) plan; a plan switched while running applies from the next scan. A player added with the Scout button or from the search box joins every plan, ticked only in the active plan. A removed player leaves every plan. “Add a new plan” creates “Plan N” with a copy of the active plan's ticks and makes it active; “Rename” renames the plan, “Delete plan” deletes the active plan (the last plan cannot be deleted; the players stay on the list). “Select all / Clear all” at the top of the list changes every tick of the active plan. There is no Save button; every change is saved at once and remembered."],
        ["Lv30+ account signs","Only a level 30+ account signs the player (5% salary cut chance). On our own account's Scout, when no other Lv30+ account can sign it, Main befriends that account and signs it; the friendship stays."],
        ["In my market","How many listings of this player our accounts have on the market (on sale + in stock). It comes from the last scan that Market › Count uses and updates by itself whenever the market is refreshed. Hover or click the number to see the split by price (e.g. 20 APK × 12 · 25 APK × 3)."],
        ["Qty","At most this many of the player are signed; empty means no limit."],
        ["Waiting","A player can be signed off a friend's Scout only in the last 10 minutes before that Scout resets (a Scout resets every 30 minutes; otherwise the game refuses with “You can sign from a friend's board only in the last 10 minutes before it resets”). A wanted player seen outside that window waits here: player, Scout's owner, buyer account and the time until the window. The reset time is read from the game once, then one timer counts (no polling, light with many accounts). When the window opens the Scout is read once: a player still there is signed and listed as usual; a player gone, or a Scout that has reset, leaves the table."],
        ["Retry after errors","When a signing fails on the connection (no answer from the game, the connection dropped, “Free agent list not found”, signed in elsewhere) the player is not lost: the buyer's roster is looked at first, and if the player is there (the game signed it but the answer was lost) it is listed as usual. Otherwise the Scout is read again a few seconds later and the player, still there, is signed again; at most 3 times for the same Scout. A refusal of the game (already signed, no TK, full roster) is not tried again. A trade to the listing account that fails on the connection is tried 3 more times. After a Scout refresh with no answer the Scout is read again at once. The summary line counts them as “tried again” and “signed although the answer was lost”."],
        ["Start · role choice","Two choices by role (Main, 2. Main, Spender, Side, Tournament, Dummy…) are always visible on the page; every change is saved at once (it applies while running too), Start begins with the saved choice without a popup, and at least one role in both lists is required: which roles to work on (their Scouts are watched, they sign) and which roles may list on the market. An account added to a role later joins too. An account that cannot list hands the signed player by trade (the same trade as Main → side) to the lister with the most TK, which lists it; the trade lowers that lister's TK, so the next player goes to the next richest one."],
        ["Stop · waiting players","When players are in the Waiting table, Stop asks whether to sign them. Yes: scanning stops, only those players are signed when their window opens, then it stops by itself. No: it stops, the list is kept and the next Start looks at those players first. \"Clear the table\" in the Waiting header removes every player from it (they are not signed). \"Reset all\" in the list's \"Signed\" column header resets every player's signed count at once."],
        ["Not signed","Players seen but not signed, with the reason (no fitting account, no Lv30+ friend, error)."],
        ["Player in the starting five","The game sells and trades away only bench players and keeps at least 5 in the roster. When a signed player lands in the starting five of an account that had only 4, a bench player takes his slot first; with nobody on the bench the cheapest Scout player is signed and stays. Then the player is listed or traded to the account that lists him."],
        ["Salary cap","Only an account whose salary cap still has room for the player's salary signs him; with none he is not signed and the reason says \"cap\"."],
        ["End time", "Optional time (HH:MM, system clock). Once reached, the box empties. When it comes Scout Hunter stops like a plain Stop (the Waiting list is kept, nothing is asked) and Activity gets “End time reached, stopped”. A time earlier than now means that time tomorrow. Empty = no end time; it can be changed or cleared while running. It still applies after an app restart (if it passed while closed, it stops right after opening)."]
      ],
      rules: ["When the player is already in the roster of every account that could sign it (the game does not let an account have it twice), the already-owned way is used: sides first, Main last. That account notes and takes off its own copy's equipment, skill and lineup, parks the copy on the market at 9,999,999 TIX, signs and lists the new player (or gives it to a side), then takes its own copy back from the market and puts the equipment, skill and lineup back on.", "Scouts are read without signing in (nobody is signed out); every Scout is read again right when it renews every 30 minutes.","Our own accounts whose role is not chosen are never touched: their Scout is not read as a friend's Scout either and nothing is signed off it (e.g. the Kartc accounts when Dummy is not chosen; no clash with TK transfer).","Who signs: on our account's Scout that account when it has the TK; otherwise a friend account of ours with the TK; otherwise an account of ours with the TK befriends it and signs. From someone else's Scout only our accounts that are their friends can sign; with none it is not signed and a warning is written.","Main may sign over its existing friendships and its own Scout; Main's friends list is never changed. An account Auto Trade is using, or whose Auto Play runs in the browser, does not sign.","Secret players are recognised by their price. After an app restart Scout Hunter goes on by itself.", "The Scout page is now the \"Scout\" tab of Scout Hunter.", "The “Not signed” table gives the real reason: the owner of the Scout is not ours and has no friend of ours, or how many accounts were short of TK, busy in another job or had a full roster."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "bag", icon: "🎒", name: "Bag",
      what: "The item use page: X2 EXP, Random Card, Funds Exchange, Laborer Contract, Anesthesia and Shops (PVP / Guild / Go-up points, buying EXCLUSIVE equipment) tabs. X2 EXP shows each account's count and the time left of a running one; Random Card opens Random A / S cards on many accounts at once; Funds Exchange uses the Funds Exchange items (they add TK) on many accounts at once; Gift boxes opens the card packs and Xmas boxes on many accounts at once; Laborer Contract re-rolls the salary of a player you choose. The players that come out or get a contract can be fired, turned into cards or listed.",
      steps: ["“Read bags” reads the X2 EXP counts of every account (no sign-in).","“Use” on a row, or tick accounts on the left and “Use on selected”."],
      buttons: [
        ["Use","Uses one X2 EXP item on that account (the shortest kind when there are several)."],
        ["Use on selected","Uses one on every ticked account, all at once. When one is already running you are asked first."],
        ["Read time left","Reads the time left of an item used by hand in the game; the account signs in for a moment."],
        ["Random Card · Kinds to open","Every kind of Random A / S card and Base A / S Salary card has its own column; the boxes choose which are opened. With “At most per account” empty, every card of the chosen kinds is opened."],
        ["Gift boxes · Open on selected","Opens the gift boxes on every ticked account at the same time (asks first). The card packs that came with the 2026-12-22 update (\"Random X / S / Star Card Pack - 1…5 Star\": 5 random Star Cards of that level) and the Xmas ranking boxes (a +12 equipment set) are here; they are not sold in the shop, they come from events and rewards. Hover a column title to see what is inside; the \"Came out\" column shows what came. Card packs never go to the Random Card tab. One summary line goes to Activity at the end."],
        ["Shops · Read shops and points","Reads the EXCLUSIVE (player-only) equipment of the PVP, Guild and Go-up shops and its prices, every account's PVP medals, Go-up points, first five and the exclusive pieces in its bag, without signing in; Guild points (MP) come from one read per alliance. The prices stay on top and come from the game at every read."],
        ["Shops · Pieces / Shops / Player","Choose the pieces (Jersey, Pants, Sleeves, Headband, Shoes) and the shops; with several shops each piece is bought once, from a shop whose points cover it. Each account's player is chosen automatically: first a player whose set is half done (some of his exclusive pieces, not all), else its X player (when the shops have his set), else the highest rated first-five player whose set is in the shops; you can change it; clicking the player cell shows the account's first five on top as \"on the roster\" (the X player marked). The Player box on top + \"Apply to selected\" choose in bulk. A piece already in the bag is skipped. The \"Owned\" column shows the chosen player's five exclusive pieces: ✓ on the player (equipped), 🎒 in the bag but not equipped, — missing; the player list shows next to each player how many of his pieces the account has. To buy suggests only the missing pieces: a piece equipped or in the bag is skipped, the same piece is never bought twice."],
        ["Shops · Buy on selected","Buys on every ticked account at the same time (first says the points it spends); on one account the buys keep the game's waiting time. The points are read again after. An account whose points reach none of the chosen pieces stays in the table as \"not enough points\" and is also in the folding table below with points / price and what is missing in each shop. \"Select alliance accounts only\" selects every account that has an alliance."],
        ["Funds Exchange · Use on selected","Uses the Funds Exchange items on every ticked account at the same time (asks first); the accounts get TK. Every kind whose name ends in “Funds Exchange” (e.g. the Senior Funds Exchange from the Battle Pass) has its own column. “TK gained” is the TK after the use minus before. One summary line goes to Activity at the end."],
        ["Random Card · List selected / Fire selected","Lists (at the row's price) or fires every ticked player of the list, on all accounts at once; asks first. Price: a Base player is always 99,999 TIX; else the player's Auto Trade price; else 20 APK. A player with no price is skipped."], // @strip(match)
        //@only(match) ["Random Card · List selected / Fire selected","Lists (at the row's price) or fires every ticked player of the list, on all accounts at once; asks first. Price: a Base player is always 99,999 TIX; else the player's Pricing price; else 20 APK. A player with no price is skipped."],
        ["Random Card · Open on selected","Opens the cards on every ticked account at the same time (asks first). When the game refuses (e.g. a full roster) that account stops, the others go on."],
        ["Players from the cards","The players that came out of the cards are listed with value, salary and Base. List (price from Auto Trade pricing), To cards (moved to main and turned into cards), Fire (cannot be undone, asked first)."], // @strip(match)
        //@only(match) ["Players from the cards","The players that came out of the cards are listed with value, salary and Base. List (price from the Pricing tab), To cards (moved to main and turned into cards), Fire (cannot be undone, asked first)."],
        ["Laborer Contract · Read players and contracts","Reads every account's roster, your own market listings and the Laborer Contracts in the bags, without signing in."],
        ["Laborer Contract · Choose / Apply the contract","Choosing a player shows its matches in the last 30 days and its salary range (the game needs at least 10 matches with different salaries). Choose the account whose contract is used and the kind (Normal / Special); a listed player is taken off the market, a player on another account is traded there, then the contract is used. The player goes to the list below with its old and new salary (list / to cards / fire)."],
        ["Anesthesia · Read rosters","Reads every account's injured players (starter / bench, healed or not and until when) and the Anesthesia in its bag, without signing in."],
        ["Anesthesia · Use Anesthesia on selected","Uses the given number of Anesthesia per player on the ticked injured players (Select all / Starters only), on all those accounts at once. An account without Anesthesia shows “No Anesthesia” on its row and cannot be ticked. The heal lasts a while."],
        ["Anesthesia · Open injured accounts one by one","Opens the accounts with an injured starter (or the accounts of the ticked rows) in a visible browser with the saved password; “At once” windows stay open, closing one opens the next. The open account's other jobs wait until its window is closed, so the app does not sign it out. “Stop” empties the queue and closes the open windows."],
        ["Anesthesia · Swap with bench","On the ticked accounts swaps the injured starter for a healthy bench player (one who plays that position first). The player goes back to the starting five once healthy."],
        ["Anesthesia · Decision table","Each injured player's row shows value, salary, Base and the Auto Trade market price; pick “list on market / fire / nothing” on the row. Rule buttons like “S- and above → list, the rest → fire” apply to the ticked rows (all when none is ticked); grade order D- … S+. “Apply decisions” signs a new player for an injured starter (own Scout first; a friend's Scout can only be signed in the last 10 minutes before it resets, so when the fitting players are only there the log says “the first window opens in N min” and the bench swap is tried), and lists or fires an injured bench player directly."], // @strip(match)
        //@only(match) ["Anesthesia · Decision table","Each injured player's row shows value, salary, Base and the market price; pick “list on the market / fire / nothing” on the row. This edition gives players no automatic market price, so the price column stays empty and “list on the market” leaves a player without a price on the bench (logged); to keep an injured player waiting on the market use the 999999 TIX choice of “Replace from Scout”. Rule buttons like “S- and up → list, the rest → fire” apply to the ticked rows (all when none is ticked); grade order D- … S+. “Apply decisions” signs a new player for an injured starter (own Scout first; a friend's Scout can only be signed from in the last 10 minutes before its refresh, so when only friends have a fitting player the log says “first window in N min” and a swap with the bench is tried), lists or fires an injured bench player directly."],
        ["Anesthesia · Automatic settings","“Swap an injured starter for a healthy bench player automatically” is on by default. “Use Anesthesia automatically” is off by default; turning it on asks for the accounts. When a match does not start because of an injury the app tries these by itself."]
      ],
      rules: ["Injuries: the game starts no match while a starter is injured and not healed. The app knows it: it logs the refusal once, tries the automatic fix first (bench swap, Anesthesia when turned on). If that does not work, that account's Auto Play stops with an error: its row shows a red “Injured player” and a “Go to Anesthesia” button, and a window lists the accounts that stopped. Heal or put a healthy player in the starting five, then start Auto Play again.", "The end of every item the app uses is kept, so the time left shows without signing in.","Reading and using run on every account at once (141 bags are read in ~2–3 seconds). No browser opens, so it costs no RAM; PVP, Go-up, Boss, Office, Rosters, Market, Cheer and Slot now work the same way."], // @strip(match)
      //@only(match) rules: ["Injuries: the game starts no match while a starter is injured and not healed. The app knows it: it logs the refusal once, tries the automatic fix first (bench swap, Anesthesia when turned on). If that does not work, that account's Auto Play stops with an error: its row shows a red “Injured player” and a “Go to Anesthesia” button, and a window lists the accounts that stopped. Heal or put a healthy player in the starting five, then start Auto Play again.", "Reading and using run on every account at once. No browser opens, so it costs no RAM."],
      tips: [], problems: []
    },
    {
      id: "equipment", icon: "🧤", name: "Equipment",
      what: "Shows the equipment and materials in an account's bag and does Convert, Craft, Enchant, Enhance, Refine, Collections and Skills without opening the game.",
      steps: ["Choose the account and press “Scan”.", "Choose the action on a tab, pick the piece and the amount, apply.", "When done press “Close” to close the account's session."],
      buttons: [
        ["Outfit first five · Legendary and Mythic", "Legendary and Mythic are made player by player, completing sets: first the players who already have pieces at that quality (Exclusive pieces count; 3 Exclusive + 2 Legendary open the Legendary set), the most first; then the others. Missing slots go in the game's order (Jersey, Pants, Sleeves, Headband, Shoes). The +12 All-Star it needs (+12 Legend's for Mythic) is taken off that player first and the new piece goes on in its place; else it comes from the bag or, with the option on, from another player (the bench first). Legendary and Mythic pieces stay on the player who wears them. Account level limits: Epic 20, Legendary and Exclusive 40, Mythic 60."],
        ["Outfit first five · Craft Exclusive pieces", "The chosen accounts are scanned; an account with 50 Shattered Essence of a slot can craft a player's own piece for that slot. It is never crafted for a random player: a player who has Exclusive pieces of his own but misses this slot is chosen by itself, otherwise you choose (the list shows the roster players this slot has an Exclusive for, with the gear they wear). \"Craft the chosen\" crafts the pieces and puts them on the chosen players."],
        ["Outfit first five tab", "On every chosen account at the same time: for each slot of the first five (5 × 5 = 25 pieces) with no piece at the chosen quality or better, one is crafted at that quality, then the best gear is put on the first five. Pieces worn or in the bag at that quality or better count. Quality order: Mythic > Exclusive > Legendary > Epic > Rare > Uncommon > Common. Gear goes on from the highest Price player down, an X player always first; an Exclusive goes only on its own player. Pieces on the bench or lower ones in the first five are moved around. Legendary / Mythic need a +12 All-Star / Legend's piece of the same slot: when there is none you choose to craft it and enhance it to +12 or to use only ready +12 pieces; +12 pieces players wear can be taken off and used too. With \"For\" the same is done for the bench or the first five + bench (with the bench alone the first five keep their pieces); a player below A- cannot wear Epic or above, so he gets Rare (Pro)."],
        ["Convert tab · Bulk convert", "On every chosen account at the same time, Fabric is turned into Refine Stone (5 Fabric = 1 stone). For each rarity you write the most conversions to do, or tick \"All\"; a rarity left empty is not touched. The game takes at most 100 conversions at once, so more are done in parts of 100, one after the other."],
        ["Refine tab · Bulk refine", "On every chosen account at the same time, the gear at the chosen lowest quality or better is refined up to the target refine level. Order: Mythic first, then (when done or none) Exclusive, then Legendary; with Epic chosen, Epic comes last. In each group the pieces players wear go first, then the higher refine levels. With \"Only pieces players wear\" off, bag pieces are done too. An account whose Ore runs out stops."],
        ["Enchant tab · Bulk enchant", "On every chosen account at the same time, the Epic / Legendary / Mythic gear at the chosen lowest quality or better is enchanted until its enchant % reaches the target (each try uses 1 Scroll of Enhancement; the values change randomly and can drop too). The order is the Bulk refine one: Mythic, Exclusive, Legendary, Epic; in each group the worn pieces first. With \"Only pieces players wear\" on, the bag is left alone. At most the number of scrolls you write is used on a piece; an account stops when its scrolls run out. The result shows, for every account, the pieces that reached the target and the scrolls used."],
        ["Account choice · By role", "In the account menu of every bulk job on the Equipment page you can pick a role and choose the accounts in one click with \"Only this role\" or \"All but this role\"."],
        ["Enhance tab · Enhance the first five's gear in bulk", "On every chosen account at the same time, every piece the first five wear at the chosen lowest quality or better is enhanced up to the target. The best quality first (Exclusive before the Legendary of its rarity), then the higher levels. When a quality runs out of stones it stops; the others above the lowest quality go on."],
        ["Collections · Select all of these", "With “Max +” and “Max quality” chosen, adds to the selection the unfinished sets whose every piece stays within both limits (e.g. +12 and Rare: Common, Uncommon, Rare and mixed Rare/Uncommon sets; a set with a +13 or an Epic piece is not selected). Without both the button does nothing. Then pick the accounts and start with Register / Prepare."],
        ["Dismantle tab","On every chosen account at the same time, dismantles the bag pieces (not worn) that are below both limits. Example: with +7 and Epic, pieces up to +6 and up to Rare go; a +8 Rare or a +5 Epic stays. The number of pieces for the open account is shown first. It cannot be undone, so you are asked before it starts."],
        ["Convert / Craft / Enchant / Enhance / Refine", "The same actions as in the game. Convert and Craft make at most 100 at a time."],
        ["Prepare (collection)", "Makes the missing pieces of a set, raises them to the needed + level and registers them. Several sets and accounts can be done at once."],
        ["Clicking a piece (collection)", "Prepares and registers only that piece."],
        ["Skills", "Shows the skills of the 11 containers; a container is assigned to a player, skills are locked and 2 free shuffles are made a day."],
        ["Bulk material upgrade (Craft → Material)","Pick the accounts, the start and target rarity (e.g. Common → Rare) and Fabric / Refine Stone; on every chosen account at the same time each step crafts as many as it can (at most 100 a craft, with the game's cooldown in between)."],
        ["Bulk enhance / refine / enchant","Tick pieces in the table under the Enhance, Refine and Enchant tabs and enter the target (e.g. +7); the ticked pieces are brought to the target one after the other. For Enchant a target % and a scroll limit per piece are entered."],
        ["Roster tab","The 5 gear slots of every roster player: pick a bag item of the same type in an empty slot to put it on, × takes it off. “Quick equip” is the game's Quick Equip; “Take all off” works on one player, “Take off the whole roster” on everyone (asked first)."],
        ["Common skill plan","On top of the Skills tab: a 1st, 2nd and 3rd choice for each position; “Apply on the chosen accounts” runs on every chosen account of level 30 and above at the same time. “For”: “Starting five + bench” (default; a bench player gets the plan of his first listed position) or “Starting five only”."]
      ],
      rules: [
        "A collection takes a piece only at exactly the required + level.",
        "If Refine Stones run out during enhancing it stops and shows the “Last enhance report”.",
        "The enhance cap is +20 (+10% per level). Stones per try: 1 for +1..+12, 10 for +13..+15, 15 for +16..+20; a failed try costs the same stones. The collection Prepare plan and the bulk enhance use this price list to check whether the stones are enough.",
        "Shuffles and slots that need tickets are never used.",
        "Equipment work needs a sign-in; the account is signed out wherever else it is open.",
        "In the material upgrade the recipe under Uncommon turns Common into Uncommon and the one under Rare turns Uncommon into Rare: Fabric 10 to 1, Refine Stone 4 to 1 up to Rare and 10 to 1 after that.",
        "In a bulk run, when a piece runs out of stone (Ore for refine, scrolls for enchant) the run stops there and the result list says so.",
        "Skill plan: first every player gets the container that fits his position best (the 1st, else the 2nd, else the 3rd; within a choice the higher colour first: red SUPERIOR > purple INTERMEDIATE > blue PRIMARY; with none of them any container). Position: the player's court slot, on the bench his first listed position.",
        "Skill plan: then the 2 free daily shuffles are used on spare containers no player uses; when something better comes up the old container is taken off the player and the new one given. A free shuffle never gives a red (SUPERIOR) skill. Paid shuffles and tickets are never used.",
        "Skills are open only on accounts of level 30 and above; the Skills tab does not list the others. All open slots of a container count (the 2nd slot opened with tickets at level 40 too)."
      ],
      tips: ["A failed enhance is the game's normal chance, not an error."],
      problems: []
    },
    {
      id: "market", icon: "🏪", name: "Market",
      what: "Scans the accounts' market listings, collects the money of sold players and relists expired ones.",
      steps: ["Select accounts and press “Scan selected”.", "Collect the sales with “Claim only accounts with sales”.", "Load the expired ones with “Load expired”, give a price and put them back with “List selected”."],
      buttons: [
        ["Auto-fill the table","On the Listings tab (formerly Customer pick). Choose an account and press “Scan cards”: its players come into the table with their stars and the cards they hold (No Team and X players left out). “In my market” is our listings of that player that can be picked (BASE, customer accounts and salaries under the floor are not counted). Type a “Count” for each player or enter a “Target star” and press “Fill”: the cards needed for that star are written (the held cards are taken off, 4 cards = one level up; players at that star get 0; failed syntheses above 2★ are not counted). A count is never more than In my market. The account, target star and counts are kept. The old way is under “Paste a list (old)”: player + remaining count. “Pick” ticks the two tables of the last scan are ticked by the rules: no BASE player, no customer account, no listing under the salary floor (in the result table’s “Salary floor” box you can type each player’s lowest salary: that salary and above are picked, below never; a player left empty keeps the form’s “% of value” rule; press “Pick” again after a change, the floors are remembered); the priority accounts (name prefix) first, then the highest salary, on a tie EXPIRED first; Wembanyama has its own rule. The extra rule (e.g. remaining over 25 → +12) is written in the form each time. The result table shows per player the need, picked, short, lowest salary and prices outside 20–25 APK; a click on a player shows the account, salary and price of every picked listing. Only ticks: nothing is moved or repriced."], // @strip(pro,basic,match)
        ["Scan selected", "Reads the listings."],
        ["Claim sales of selected / Claim only accounts with sales", "Collects the money of the sales."],
        ["Load expired / List selected", "Relists expired players at a new price; “Suggest” proposes a price from the cheapest rival listing."],
        ["Accounts at once", "How many accounts scan and claim at the same time; scheduled claiming uses it too."], // @strip(basic)
        //@only(basic) ["Accounts at once", "How many accounts scan and claim at the same time."],
        ["Take off market / Take off and fire", "Takes the selected listings back to the roster; “Take off and fire” asks first, then takes them off and fires them (cannot be undone)."],
        ["Bulk price for the ticked","Fills the “New price” boxes of the ticked listings at once: a fixed price, a % of the old price (e.g. -10 = 10% cheaper) or ± an amount on the old price; it can also switch the currency to APK/TIX. It does not list; press “List selected / update price” afterwards."],
        ["Move the picked ones to an account","Moves the ticked listings to the account you choose: the seller takes the listing back, gives the player to the target by a Trade Center trade, and the target lists it at the same price and currency (APK/TIX). When the seller or the target already has the same player, the “already own” way is used (the copy is parked and comes back afterwards; a 5-player roster signs a temporary Scout player and fires it after). The target pays the player's price in TK (trade rule); without the TK or with a full roster (11) the player is listed again on the seller at the same price. Auto Play stops on the target for the whole run and on a seller only while its own listings are moved (it comes back right after); Scout Avcısı and Market leave these accounts alone. Each player's status is shown live; a summary goes to Activity at the end. There are two modes: “Automatic” does it all. With “I join the room myself” the app does not sign the target in: the seller takes the listings back (5 at a time) and opens a Trade Center room named after the target without a password; you join it in the game with the target, the players are given when the one who joined is the target, and you accept the trade and list them yourself. Somebody else joins → the room is closed and opened again; the room is renewed every 10 minutes, and with nobody in 30 minutes the players are listed again on the seller at the old price. With “Make cards on the target” the player goes to the target the same way but is not listed: the target makes it a Star Card (Make); a failed trade lists it again on the seller at the old price, a player that cannot be made a card after the trade stays in the target's roster. Different players of one seller go in a single trade, 5 at most; a second listing of the same player waits for the next trade. Listings the target has no room or TK for are not taken off the market at all. Pause stops after the trade being made and Continue goes on from there. When a run ends with players left (stopped or failed), Continue the rest tries exactly those listings again: the same seller, the same player, the same salary; a player no longer on the market is skipped. If the game stops answering, the connection is opened again and the trade tried once more; after 3 such trades in a row the run pauses by itself."], // @strip(match)
        //@only(match) ["Move the picked ones to an account","Moves the ticked listings to the account you choose: the seller takes the listing back, gives the player to the target by a Trade Center trade, and the target lists it at the same price and currency (APK/TIX). When the seller or the target already has the same player, the “already own” way is used (the copy is parked and comes back afterwards; a 5-player roster signs a temporary Scout player and fires it after). The target pays the player's price in TK (trade rule); without the TK or with a full roster (11) the player is listed again on the seller at the same price. Auto Play stops on the target for the whole run and on a seller only while its own listings are moved (it comes back right after); Scout Avcısı and Market leave these accounts alone. Each player's status is shown live; a summary goes to Activity at the end. There are two modes: “Automatic” does it all. With “I join the room myself” the app does not sign the target in: the seller takes the listings back (5 at a time) and opens a Trade Center room named after the target without a password; you join it in the game with the target, the players are given when the one who joined is the target, and you accept the trade and list them yourself. Somebody else joins → the room is closed and opened again; the room is renewed every 10 minutes, and with nobody in 30 minutes the players are listed again on the seller at the old price. Different players of one seller go in a single trade, 5 at most; a second listing of the same player waits for the next trade. Listings the target has no room or TK for are not taken off the market at all. Pause stops after the trade being made and Continue goes on from there. When a run ends with players left (stopped or failed), Continue the rest tries exactly those listings again: the same seller, the same player, the same salary; a player no longer on the market is skipped. If the game stops answering, the connection is opened again and the trade tried once more; after 3 such trades in a row the run pauses by itself."],
        ["Group row", "The row of grouped accounts shows the group's totals: Listed, Sold, Expired and the latest scan time. When accounts have errors it says “1/10 Error” (1 of 10 accounts has an error; hover to see why). Scan scans every account of the group, Claim collects the sales of those with sales."],
        ["Count tab", "Shows from the listings of the last “Scan selected” how many of each player are on sale and how many in stock (expired, not on sale); APK and TIX are counted together. Every player of the Players list is a row (0 when none), listed players not on that list come last as “Extra”. A click on a player shows how many of each salary are on sale and in stock. Filters: Grade, Account (only the chosen accounts' listings are counted), Position, BASE only (listings with a salary at or under the base; a player with none is hidden), Value min–max, Price min–max with APK / TIX, and Salary min–max; Reset clears them all."],
        ["Row click (Listings)", "In the On sale and Expired tables a click on a row picks that listing, another click unpicks it. The On sale (waiting on the market) table is on top, the expired one below."],
      ],
      rules: [
        "Before every sale, cancel and claim, the game's market wait time is asked and exactly that long is waited.",
        "“Already owned” listings can be listed too; the app tries the Already owned method.",
        "A player taken off the market that cannot be listed again is marked and stays in the roster.",
        "Listings expire every day at 19:05 (TR, 00:05 Manila). “Was on sale” = expired at the last expiry; older ones are “Stock”. Listings scanned before the day turned that still look listed count as expired too.",
        "When relisting, a sale answered “being processed by another operation” is waited out and tried again; the player is not left in the roster."
      ],
      tips: ["Tables show Value, Salary and Base together; a BASE badge appears when the salary is under Base."],
      problems: []
    },
    {
      id: "trade", icon: "🏛️", name: "Trading Hall",
      what: "Scans the game's Trading Hall and lets you filter by price, salary, Base, value and value change. You can buy players here and turn them into cards.",
      steps: ["Scan with “Refresh Trading Hall”.", "Filter with the filters or presets.", "On a listing choose the account in “Buy ▾”, or tick several listings in the left column and press “Buy all” / “Buy all and turn into cards”.", "In “Bought players” give a price and list them, or (if bought with Main) turn them into cards."],
      buttons: [
        ["Row click","A click on a player's row picks it (for the bulk buy), another click unpicks it."],
        ["Refresh Trading Hall / Stop at price", "Scans from the start; stops at the given price. The old listings stay on screen during the scan; when it ends the list is replaced and listings that left the market are gone."],
        ["Auto scan / interval / Seconds-Minutes-Hours", "When on (default, 1 minute) the Trading Hall is scanned again by itself the chosen time after the previous scan ended (with the price and currency of the last manual scan). Seconds and minutes take 1–60, hours 1–24. The setting is remembered; it runs whatever page is open."],
        ["Presets and filter groups", "Player, Salary, Price, Base and Auto Buy groups; Reset clears them all."], // @strip(basic,match)
        //@only(basic) ["Presets and filter groups", "Player, Salary, Price and Base groups; Reset clears them all."],
        ["Only my accounts ▾", "The button in the Base group shows only the listings whose seller is one of our own accounts (it does not go together with Hide mine). The arrow next to it opens the account menu: accounts are grouped, a whole group or some accounts inside it can be picked; none picked = every account. The choice is remembered."], // @strip(match)
        ["Buy ▾", "Accounts are sorted by the listing's currency, most first; those that cannot pay are greyed out."],
        ["Bought players", "Give a price and currency and list; a listed player's price is updated. Clear all removes the rows of the list (the players are not touched)."],
        ["Buy all / Buy all and turn into cards", "Works only for the selected listings (hidden with nothing selected). Then pick the account that buys; each account shows how many listings it can pay. The listings are bought one by one; it stops at the first one the account's APK / TIX cannot pay. With turn into cards the game's own \"Buy & Make\" is used: the listing price is paid and a Lv1 star card comes instead of the player; the roster does not change and a player the account already owns can be bought too (the old buy-then-convert way stays only as a fallback if the reply does not report the card). When the game asks to wait it waits that long and tries again. Stop ends it half way."],
        ["Turn into card", "Only for players bought with Main; warns first if the salary is far under the value or it is a Base player."],
        ["Auto Buy labels", "Meets the conditions, Watched · salary matches, Watched, Not watched."] // @strip(basic,match)
      ],
      rules: ["While you are working on the page (a listing selected or ticked, typing in a field, a window/menu open, or you clicked/scrolled the list in the last 2 minutes) the auto scan waits and “Auto scan on hold” shows; it runs as soon as you are done. Your selection, filters and page are kept by a refresh; a selected listing that left the market drops out of the selection.", "The auto scan writes no Activity lines; only errors are written.", "A few seconds pass between two purchases; the game treats very fast buying as abuse.", "Base only shows the same listings as the game's “Base only”.", "“Hide mine”, when on, removes listings sold by one of our own accounts; it works together with every other filter."],
      tips: [], problems: []
    },
    // @strip-begin(match)
    {
      id: "owned", icon: "♻️", name: "Already owned method",
      what: "The game does not let an account buy, sign from Scout or take back from the market a player it already has. The app then parks the roster copy on the market for a while, does the work and brings the original back with everything it had. Auto Buy, relisting, Auto Trade and Scout Hunter use it by themselves; Draft never does.", // @strip(basic)
      //@only(basic) what: "The game does not let an account buy, sign from Scout or take back from the market a player it already has. The app then parks the roster copy on the market for a while, does the work and brings the original back with everything it had. Relisting and Auto Trade use it by themselves.",
      steps: [],
      buttons: [
        ["1 · Preparation", "The copy's equipment, skill and the starting five are noted; equipment and skill are removed and the player is parked on the market at 9,999,999 TIX."],
        ["5-player roster", "The roster cannot go down to 4, so the cheapest Scout player the account's TK covers is signed first; it is fired again when the work is done. A full salary cap does not stop it (the game lets an account go over the cap, it only cannot play a match then; the player is fired seconds later). While Market relists / takes off on an account, Scout Avcısı signs nothing there; while Scout Avcısı signs on an account, Market waits for it (at most 3 minutes)."],
        ["2 · The work", "The player is bought, signed from Scout or listed at the new price."],
        ["3 · Restore", "The original is taken back from the market, the same equipment and skill are put on and the starting five go back to their places; the Scout player signed to make room is fired. A roster read with no answer is tried again a few times."]
      ],
      rules: ["If the roster has 5 players and the Scout has no player the account can sign: Scout skips the player, Auto Buy tries the other accounts.", "Every step is written to Activity; if a piece cannot be put back, it says which one."], // @strip(basic)
      //@only(basic) rules: ["If the roster has 5 players and the Scout has no player the account can sign: Scout skips the player.", "Every step is written to Activity; if a piece cannot be put back, it says which one."],
      tips: [], problems: []
    },
    // @strip-end
    {
      id: "activity", icon: "📜", name: "Activity (Logs)",
      what: "A record of everything the app did: successes, warnings and errors. The first place to look when something goes wrong.",
      steps: ["Filter with Account, Service and Type.", "For older days use the day choice or search all days."],
      buttons: [
        ["Account / Service / Type filters", "Show only what you need."],
        ["Day choice and search", "Opens older days and searches all of them."],
        ["Save error report", "Saves the warnings and errors of the last days to a file (no passwords)."],
        ["Log folder", "Opens the folder of the daily log files."]
      ],
      rules: [
        "Each day is kept in its own file for 30 days.",
        "If a service's connection drops because the account was opened elsewhere, it says which service dropped and who took the account.",
        "If two services keep taking one account from each other, the wait grows; after 5 times in 10 minutes the service stops reconnecting."
      ],
      tips: ["After a PVP run a per-account result table shows at the top."],
      problems: []
    },
    {
      id: "settings", icon: "⚙️", name: "Settings",
      what: "Language, look, menu layout, app behaviour and factory reset.",
      steps: [],
      buttons: [
        ["Language", "Turkish, English, Filipino or automatic by the system language."],
        ["Look", "Dark or Light mode; applied at once and remembered."],
        ["Menu layout", "Changes the names and order of the sidebar lists and where pages are; “Back to default” restores it."],
        ["App behaviour", "Keep running in the tray when the window is closed, and start with Windows."],
        ["When the game goes into maintenance", "Off (default): the systems wait and go on when the game is back. Stop everything · start again by itself: when the game cannot be reached every automation stops like \"Stop all automations\" and starts again when the game is back. Stop everything · tell me: they stop, and when the game is back a notice and a sound come; you start them with Resume."],
        ["IP routes (proxy)","The game lets at most 20 teams of one IP play PK at the same time. The accounts you choose connect from a server's IP instead of your home IP, and every IP gets its own 20 PK places (Auto Play's PK places are counted per IP too). Add a server: a name, the server IP, the user (Oracle Linux: opc, Ubuntu: ubuntu) and the SSH key file; Save. “Prepare the server” installs a small proxy on it that listens only inside (once is enough); the app opens an encrypted SSH tunnel to the server and opens it again when it closes. “Check the IP” shows the IP the game sees. Pick the accounts in “Accounts going out through this server”; an account goes out through one server only. While a tunnel is closed its accounts do not fall back to the home IP; they wait until it is open. A free server: Oracle Cloud Always Free (2 AMD + up to 4 ARM servers, each with its own IP). On the card in Settings every IP (this PC's home IP at the top) shows how many accounts are connected to the game (Online) and how many new sign-ins with the password were made today; clicking Online lists the accounts connected through that IP. New sign-ins are written to Activity once an hour as one line split by IP. Every server gets 8 parallel tunnels (the accounts are spread over them, the IP stays the same)."],
        ["Factory reset", "Puts the app back to a fresh install; with “Keep saved passwords” the accounts stay. The answers learned by the Quiz are always kept."]
      ],
      rules: ["Menu layout: press and drag a page to sort it or move it to another list; drag a list by its ⋮⋮ handle."], tips: [], problems: []
    },
    // @strip-begin(pro,basic,match)
    {
      id: "licenses", icon: "🔑", name: "Licenses",
      what: "Only in your own edition: makes the license keys of the editions you share, shows who uses them on which computer, and approves, blocks or deletes a device.",
      steps: [
        "Under “New license” type a label (the person's name) and choose the type: Plain (Basic), Pro or Cards.",
        "Press “Create key”, copy the key and give it to the person."
      ],
      buttons: [
        ["Cards", "The key of the separate edition that holds only the Cards page. That edition has just the Cards page (Teams, Player List, Synthesis, Activate) and an “Add account” form for the person's own accounts; no menu, Settings, Guide or Activity. Always the light look; the language follows the computer."],
        ["Device limit / End / Approval", "How many computers the key runs on, when it ends, and whether a new computer waits for your approval."]
      ],
      rules: [
        "Every key is for one edition: a Cards key does not open Pro or Basic, and their keys do not open Cards.",
        "The Cards edition does not contain the code of the other features at all; nothing is hidden, the files are simply not in its installer."
      ],
      tips: [], problems: ["If a key of the “Cards” type cannot be created, the license server needs its update (the database rule and the license-admin function)."]
    },
    // @strip-end
    {
      id: "troubleshoot", icon: "🛟", name: "Troubleshooting",
      what: "Common situations and what to do.",
      steps: [],
      buttons: [],
      rules: [],
      tips: ["For a problem you cannot solve, make a file with Activity → “Save error report” and note when it happened."],
      problems: [
        ["The screen went white but the work goes on", "The window crashed while the automations keep running in the background. The app now reloads the window by itself; if it does not, close and open the app."],
        ["A yellow bar is at the top", "The game cannot be reached. Do nothing; everything continues by itself when the game is back."],
        ["An account gets signed out of the game", "Work that needs a sign-in is running on that account (Scout signing, Equipment, Elite Ascent…). Reading never signs it out; you can use the account as soon as that work is done."], // @strip(match)
        //@only(match) ["An account gets signed out of the game", "Work that needs a sign-in is running on that account (Elite Ascent, Prop, Anesthesia…). Reading never signs it out; you can use the account as soon as that work is done."],
        ["An automation says another system uses the account", "Stop the work on that account first, or choose “Stop and start”; the stopped system starts again by itself afterwards."],
        ["Something is signed with the wrong role", "Check the player's role in Cards → Player List; if it is not in the list, look at the “Players with a role that are not in the list” table under it."], // @strip(match)
        ["A change does not show", "Close the app completely and open it again."]
      ]
    }
  ]
};
