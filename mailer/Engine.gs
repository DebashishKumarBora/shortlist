// Shortlist mailer engine 0.5. Generated from the Shortlist source by scripts/build-mailer.mjs: do not edit by hand.
// https://github.com/debashishkumarbora/shortlist (MIT)
"use strict";
var ShortlistEngine = (() => {
  var ee = Object.freeze, B = Object.defineProperty;
  var ze = Object.getOwnPropertyDescriptor;
  var We = Object.getOwnPropertyNames;
  var qe = Object.prototype.hasOwnProperty;
  var je = (e, n) => {
    for (var t in n)
      B(e, t, { get: n[t], enumerable: !0 });
  }, Ke = (e, n, t, a) => {
    if (n && typeof n == "object" || typeof n == "function")
      for (let i of We(n))
        !qe.call(e, i) && i !== t && B(e, i, { get: () => n[i], enumerable: !(a = ze(n, i)) || a.enumerable });
    return e;
  };
  var Ve = (e) => Ke(B({}, "__esModule", { value: !0 }), e);
  var V = (e, n) => ee(B(e, "raw", { value: ee(n || e.slice()) }));

  // src/mailer/engine.ts
  var Tn = {};
  je(Tn, {
    DEFAULT_WINDOW: () => E,
    REPLY_LABEL: () => ie,
    VERSION: () => Rn,
    addWorkingDays: () => ue,
    atLocal: () => I,
    bouncedAddress: () => re,
    decodeRow: () => Me,
    fitOf: () => Ne,
    listed: () => te,
    localTime: () => D,
    matchInfo: () => Fe,
    newText: () => Z,
    nextSlot: () => de,
    normEmail: () => T,
    normEntry: () => ne,
    readReply: () => ae,
    reasonText: () => Ge,
    setPartsFn: () => ce,
    skillName: () => N,
    stopsSequence: () => se,
    tzFor: () => me,
    validEmail: () => J,
    validTz: () => Y
  });

  // src/outreach/contacts.ts
  var Je = /[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}/g;
  var Ze = /\.(png|jpe?g|gif|svg|webp|avif|ico|bmp|css|js|json|pdf|docx?|zip|mp4|webm)$/i;
  function T(e) {
    let n = String(e || "").trim().replace(/^mailto:/i, "").replace(/[?#].*$/, "").toLowerCase();
    return J(n) ? n : "";
  }
  var Ye = new RegExp("^" + Je.source + "$");
  function J(e) {
    if (!e || e.length > 200 || !e.match(Ye)) return !1;
    let [t, a] = e.split("@");
    return !t || !a || t.startsWith(".") || t.endsWith(".") || t.includes("..") ? !1 : !Ze.test(a);
  }

  // src/outreach/dnc.ts
  function ne(e) {
    let n = String(e || "").trim().toLowerCase(), t = n.match(/^@?([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/);
    return t && !n.includes("@", 1) && (n.startsWith("@") || !n.includes("@")) ? "@" + t[1] : T(n);
  }
  function te(e, n) {
    let t = T(e);
    if (!t) return !1;
    let a = "@" + t.split("@")[1];
    for (let i of n)
      if (i === t || i === a || i.startsWith("@") && a.endsWith("." + i.slice(1))) return !0;
    return !1;
  }

  // src/outreach/replies.ts
  var ie = {
    interview: "Wants to talk",
    positive: "Friendly reply",
    negative: "Not moving forward",
    optout: "Asked not to be contacted",
    auto: "Automatic reply",
    bounce: "Bounced",
    other: "Replied"
  }, _e = /\b(mailer-daemon|postmaster|mail delivery (subsystem|system)|microsoftexchange)\b/i, Qe = /\b(delivery status notification|delivery has failed|delivery incomplete|address not found|(wasn'?t|was not|could not be|couldn'?t be) delivered|undeliverable|mailbox (unavailable|not found|full|does not exist)|user unknown|no such user|recipient (address )?rejected|message (blocked|rejected)|550[ -]5\.\d\.\d)\b/i, $e = /^(automatic reply|auto(matic)?[- ]?reply|autoreply|out of (the )?office|ooo\b|away from (the )?office|vacation reply|on leave)/i, Xe = /\b(out of (the )?office|automatic reply|auto-?reply|on (annual |parental |maternity |paternity |sick )?leave|away from (the |my )?(office|desk)|limited (access to )?(my )?e-?mail|(i|i'?m|i am) (currently )?(out|away|travell?ing)|back (in the office|on) |will (be back|return) (on|by)|this (is an )?automated (message|response)|thank you for (your )?(e-?mail|message)\. ?(i|we) (will|shall) (respond|get back) (to you )?(as soon|shortly|within))/i, en = /\b(unsubscribe|remove me|take me off|(do not|don'?t|please don'?t|please do not) (contact|e-?mail|write|reach|message)|stop (e-?mailing|contacting|sending|writing)|no longer (work(ing)? (here|there|at|with)|with (the company|[A-Z][\w&]+))|not the right (person|contact|inbox|email|address)|wrong (person|inbox|e-?mail|address|contact)|not interested in (receiving|hearing)|we do not accept (unsolicited|cold)|(cease|refrain from) (contacting|e-?mailing))/i, nn = /\b(unfortunately|regret to (inform|say|let)|(not|won'?t|will not) (be )?(moving|move|proceed(ing)?) (forward|ahead)|decided (not )?to (move|go|proceed) (forward|ahead) with (other|another)|(position|role|opening|vacancy) (has been|was|is now|is) (filled|closed|on hold)|no longer (open|available|hiring|accepting)|(not|isn'?t) (a|the) (good |right |strong )?(fit|match)|pursue other candidates|other candidates whose|keep your (cv|resume|details|profile) on file|not (be )?(able|in a position) to (offer|move|proceed))\b/i, tn = /\b(interview(s|ing)?|(let'?s|let us|happy to|would love to|(we|i)'?d (like|love) to|(we|i) would (like|love) to|keen to|glad to) (talk|chat|speak|connect|meet|discuss)|(talk|chat|speak|meet|connect) (next week|this week|tomorrow|soon|on (mon|tues|wednes|thurs|fri)day)|(schedule|set up|arrange|book|find|grab) (a |an |some )?(quick |short |brief |time for a )?(call|chat|time|meeting|conversation|slot)|your availability|available (for|to) (a |an )?(call|chat|talk|speak|meet|discussion)|when (are|would) you (be )?(free|available)|(what|which) (times?|days?|slots?) (work|suit|are good)|calendly\.com|cal\.com\/|meet\.google\.com|zoom\.us\/|teams\.microsoft\.com|phone screen|screening (call|round)|first round|next (step|round)s? (in|of|would be|will be|is)|(online |technical |coding |written )?(assessment|assignment|test link|take-?home)|hackerrank|codility|hackerearth|testgorilla)\b/i, an = /\b(thank(s| you) for (reaching out|your (note|e-?mail|message|interest|application))|(forwarded|passed|shared|sent) (it|this|your (cv|resume|profile|details|application)) (along|on|to)|(will|i'?ll|i will|let me) (share|pass|forward|check|connect|loop|get back|reach out)|happy to (help|connect|chat)|great to hear|looking forward|(sounds|looks) (great|good|interesting)|impressive|(we|i) (will|shall) (review|be in touch|keep you posted))\b/i;
  function Z(e) {
    let n = String(e || "").replace(/\r/g, "").split("\n"), t = [];
    for (let a of n) {
      let i = a.trim();
      if (!/^>/.test(i)) {
        if (/^(on .{4,140} wrote:|-{2,} ?original message ?-{2,}|_{5,}|from: .+@|sent from my (iphone|android|phone|mobile)|get outlook for)/i.test(i)) break;
        t.push(a);
      }
    }
    return t.join("\n").trim();
  }
  function ae(e) {
    let n = Z(e.body), t = String(e.subject || ""), a = String(e.from || ""), i = t + "\n" + n, r;
    return _e.test(a) && (r = i.match(Qe) || i.match(/\b(failure|failed|returned)\b/i)) ? { kind: "bounce", why: r[0] } : (r = t.match($e)) ? { kind: "auto", why: r[0] } : (r = n.match(Xe)) && n.length < 900 ? { kind: "auto", why: r[0] } : (r = n.match(en)) ? { kind: "optout", why: r[0] } : (r = n.match(nn)) ? { kind: "negative", why: r[0] } : (r = i.match(tn)) ? { kind: "interview", why: r[0] } : (r = n.match(an)) ? { kind: "positive", why: r[0] } : { kind: "other", why: "" };
  }
  function re(e) {
    let n = String(e || "").match(/(?:to|recipient|address|delivered to|delivery to)[^@\n]{0,40}?\s<?([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})>?/i) || String(e || "").match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})\b/);
    return n ? n[1].toLowerCase() : "";
  }
  function se(e) {
    return e !== "auto";
  }

  // src/outreach/schedule.ts
  var E = { start: 9, end: 17, days: [1, 2, 3, 4, 5] }, rn = {
    IN: "Asia/Kolkata",
    US: "America/New_York",
    CA: "America/Toronto",
    GB: "Europe/London",
    IE: "Europe/Dublin",
    DE: "Europe/Berlin",
    FR: "Europe/Paris",
    NL: "Europe/Amsterdam",
    BE: "Europe/Brussels",
    ES: "Europe/Madrid",
    PT: "Europe/Lisbon",
    IT: "Europe/Rome",
    PL: "Europe/Warsaw",
    SE: "Europe/Stockholm",
    NO: "Europe/Oslo",
    DK: "Europe/Copenhagen",
    FI: "Europe/Helsinki",
    CH: "Europe/Zurich",
    AT: "Europe/Vienna",
    CZ: "Europe/Prague",
    RO: "Europe/Bucharest",
    GR: "Europe/Athens",
    TR: "Europe/Istanbul",
    IL: "Asia/Jerusalem",
    AE: "Asia/Dubai",
    SA: "Asia/Riyadh",
    QA: "Asia/Qatar",
    EG: "Africa/Cairo",
    ZA: "Africa/Johannesburg",
    NG: "Africa/Lagos",
    KE: "Africa/Nairobi",
    PK: "Asia/Karachi",
    BD: "Asia/Dhaka",
    LK: "Asia/Colombo",
    NP: "Asia/Kathmandu",
    SG: "Asia/Singapore",
    MY: "Asia/Kuala_Lumpur",
    ID: "Asia/Jakarta",
    TH: "Asia/Bangkok",
    VN: "Asia/Ho_Chi_Minh",
    PH: "Asia/Manila",
    HK: "Asia/Hong_Kong",
    CN: "Asia/Shanghai",
    TW: "Asia/Taipei",
    JP: "Asia/Tokyo",
    KR: "Asia/Seoul",
    AU: "Australia/Sydney",
    NZ: "Pacific/Auckland",
    BR: "America/Sao_Paulo",
    MX: "America/Mexico_City",
    AR: "America/Argentina/Buenos_Aires",
    CL: "America/Santiago",
    CO: "America/Bogota",
    PE: "America/Lima"
  }, sn = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }, oe = /* @__PURE__ */ new Map();
  function le(e, n) {
    var i;
    let t = oe.get(n);
    t || (t = new Intl.DateTimeFormat("en-US", { timeZone: n, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" }), oe.set(n, t));
    let a = {};
    for (let r of t.formatToParts(new Date(e))) a[r.type] = r.value;
    return { y: +a.year, m: +a.month, d: +a.day, hh: +a.hour % 24, mm: +a.minute, dow: (i = sn[a.weekday]) != null ? i : new Date(e).getUTCDay() };
  }
  var F = le;
  function ce(e) {
    F = e || le;
  }
  function Y(e) {
    try {
      return F(Date.now(), e), !0;
    } catch {
      return !1;
    }
  }
  function D(e, n) {
    try {
      return F(e, n);
    } catch {
      return F(e, "UTC");
    }
  }
  function I(e, n, t, a, i, r) {
    let c = Date.UTC(e, n - 1, t, a, i), d = D(c, r), s = Date.UTC(d.y, d.m - 1, d.d, d.hh, d.mm) - c;
    return c - s;
  }
  function de(e, n, t = E) {
    let a = t.days && t.days.length ? t.days : E.days, i = Math.max(0, Math.min(23, Math.floor(t.start))), r = Math.max(i + 1, Math.min(24, Math.floor(t.end))), c = e;
    for (let d = 0; d < 16; d++) {
      let s = D(c, n);
      if (a.includes(s.dow) && s.hh >= i && s.hh < r) return c;
      if (a.includes(s.dow) && s.hh < i) {
        c = I(s.y, s.m, s.d, i, 0, n);
        continue;
      }
      let h = new Date(Date.UTC(s.y, s.m - 1, s.d) + 864e5);
      c = I(h.getUTCFullYear(), h.getUTCMonth() + 1, h.getUTCDate(), i, 0, n);
    }
    return e;
  }
  function ue(e, n, t, a = E.days) {
    let i = D(e, t), r = Date.UTC(i.y, i.m - 1, i.d), c = Math.max(0, Math.round(n)), d = 0;
    for (; c > 0 && d++ < 60; )
      r += 864e5, a.includes(new Date(r).getUTCDay()) && c--;
    let s = new Date(r);
    return I(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate(), i.hh, i.mm, t);
  }
  function me(e, n) {
    let t = e ? rn[e.toUpperCase()] : "";
    return t && Y(t) ? t : n;
  }

  // src/core/kb-data.ts
  var ge = '# Shortlist skills taxonomy. One skill per line:  Name|alias|alias;category\n# Prefix "=" on a name or alias: match case-sensitively (React, Go, Excel).\n# Prefix "~": only count it inside a list (a skills section, or a line with other skills),\n# because the word is common in normal sentences (Sketch, Chef, Word).\n# Categories: lang web backend mobile data db bi ml cloud devops security qa design product pm\n#             marketing sales cs finance hr ops health legal edu eng office soft\n# ---------- programming languages ----------\nPython|Python3|Python 3;lang\nJava|Java 8|Java 11|Java 17|Core Java|Advanced Java;lang\nJavaScript|JS|ECMAScript|ES6|Vanilla JS|Vanilla JavaScript;lang\nTypeScript|TS;lang\n~=C|C Programming|C language;lang\nC++|CPP|C plus plus;lang\nC#|C Sharp|CSharp;lang\n~=Go|Golang|Go language|Go lang;lang\n=Rust|Rust language;lang\nKotlin;lang\n=Swift|Swift 5|Swift language;lang\nObjective-C|ObjC|Objective C;lang\n=Ruby;lang\nPHP|PHP7|PHP 8;lang\nScala;lang\n~=R|R programming|R language|RStudio|R Studio;lang\nMATLAB;lang\nPerl;lang\n~=Dart|Dart language;lang\nElixir;lang\nErlang;lang\nHaskell;lang\nClojure;lang\n=Lua;lang\n~=Julia|Julia language;lang\nGroovy;lang\nBash|Bash scripting|Shell scripting|Shell script|Unix shell|Zsh;lang\nPowerShell;lang\nSQL|Structured Query Language;lang\nPL/SQL|PLSQL;lang\nT-SQL|TSQL|Transact-SQL;lang\nVBA|Excel VBA|VBA macros|Macros;lang\nCOBOL;lang\nFortran;lang\nAssembly|Assembly language|x86 assembly|ARM assembly;lang\nSolidity;lang\nF#|F Sharp;lang\nOCaml;lang\nVisual Basic|VB.NET|VB6;lang\nABAP|SAP ABAP;lang\n=Apex|Salesforce Apex;lang\nHTML|HTML5;web\nCSS|CSS3;web\nSass|SCSS;web\nLess CSS;web\nGraphQL;backend\nWebAssembly|Wasm;web\n# ---------- web front end ----------\n=React|React.js|ReactJS|React JS|React Hooks;web\nAngular|AngularJS|Angular.js|Angular 2+;web\nVue.js|Vue|VueJS|Vue 3;web\nVuex;web\nPinia;web\nSvelte|SvelteKit;web\nNext.js|NextJS|Next JS;web\nNuxt|Nuxt.js|NuxtJS;web\nRedux|Redux Toolkit|RTK;web\njQuery;web\nTailwind CSS|Tailwind|TailwindCSS;web\nBootstrap;web\nMaterial UI|MUI|Material-UI;web\nWebpack;web\nVite;web\nBabel;web\nStorybook;web\nThree.js|ThreeJS;web\nWebGL;web\nD3.js|D3|D3js;web\nChart.js|ChartJS;web\nEmber.js|EmberJS;web\nGatsby;web\n~=Remix;web\nhtmx;web\nWeb Components;web\nResponsive Design|Responsive web design|Mobile-first design;web\nWeb Accessibility|Accessibility|WCAG|a11y|ARIA;web\nProgressive Web Apps|PWA|Service Workers;web\nFrontend Development|Front-end development|Front end development|Frontend|Front-end;web\nWeb Performance|Core Web Vitals|Lighthouse;web\nBrowser Extensions|Chrome Extensions;web\n# ---------- back end ----------\nNode.js|NodeJS|Node JS|~=Node;backend\nExpress.js|ExpressJS|~=Express;backend\nNestJS|Nest.js;backend\nDjango|Django REST Framework|DRF;backend\nFlask;backend\nFastAPI;backend\nSpring Boot|Spring Framework|Spring MVC|~=Spring;backend\nSpring Cloud;backend\nHibernate|JPA;backend\n.NET|.NET Core|dotnet|.NET Framework|.NET 6;backend\nASP.NET|ASP.NET Core|ASP.NET MVC;backend\nEntity Framework|EF Core;backend\nRuby on Rails|=Rails|RoR;backend\nLaravel;backend\nSymfony;backend\nCodeIgniter;backend\n~=Gin|Gin framework;backend\nPhoenix Framework;backend\nQuarkus;backend\nMicronaut;backend\ngRPC;backend\nProtocol Buffers|Protobuf;backend\nREST APIs|REST|RESTful|RESTful APIs|REST API|API development|API design|Web services|RESTful services;backend\nMicroservices|Microservice architecture|Service-oriented architecture|SOA;backend\nWebSockets|WebSocket;backend\nSocket.IO|SocketIO;backend\nOAuth|OAuth 2.0;security\nSSO|Single sign-on|Single Sign-On;security\nOpenID Connect|OIDC;security\nSAML;security\nJWT|JSON Web Tokens;security\nApache Kafka|Kafka|Kafka Streams;backend\nRabbitMQ;backend\nActiveMQ;backend\nCelery;backend\nRedis;db\nMemcached;db\nElasticsearch|Elastic Search;db\nELK Stack|ELK|Elastic Stack;devops\nOpenSearch;db\nNginx;devops\nApache HTTP Server|Apache Tomcat|Tomcat;devops\nSystem Design|Distributed systems|Scalable systems|High availability|Low latency;backend\nEvent-driven architecture|Event sourcing|CQRS;backend\nServerless|Serverless architecture;cloud\nBackend Development|Back-end development|Back end development|Backend|Back-end|Server-side development;backend\nFull Stack Development|Full stack|Full-stack|Fullstack;backend\nMERN Stack|MERN|MERN stack;backend\nMEAN Stack|MEAN stack;backend\nObject-Oriented Programming|OOP|OOPS|Object oriented programming|OOAD;backend\nData Structures|Data structures and algorithms|DSA|Algorithms;backend\nDesign Patterns|SOLID principles|Clean code|Clean architecture;backend\nMultithreading|Concurrency|Parallel programming|Asynchronous programming;backend\nUnit Testing|Unit tests|Integration testing;qa\n# ---------- mobile ----------\nAndroid|Android development|Android SDK|Android Studio;mobile\niOS|iOS development|iOS SDK|Xcode;mobile\nReact Native;mobile\nFlutter;mobile\nSwiftUI;mobile\nUIKit;mobile\nJetpack Compose|Jetpack;mobile\nXamarin|.NET MAUI;mobile\nIonic;mobile\nApache Cordova|Cordova;mobile\nKotlin Multiplatform|KMP;mobile\nMobile App Development|Mobile development|Mobile apps|App development;mobile\nApp Store Optimization|ASO;marketing\n# ---------- databases ----------\nPostgreSQL|Postgres;db\nPostGIS;db\nMySQL|MariaDB;db\nMicrosoft SQL Server|SQL Server|MS SQL|MSSQL|SSMS;db\nOracle Database|Oracle DB|Oracle SQL|Oracle 19c|Oracle 12c;db\nMongoDB|Mongo;db\nMongoose;backend\nCassandra|Apache Cassandra|ScyllaDB;db\nDynamoDB|Amazon DynamoDB;db\nSQLite;db\nFirebase|Firestore|Firebase Realtime Database;db\nSupabase;db\nNeo4j|Cypher;db\nGraph Databases|Graph databases|Graph database;db\nCouchDB|Couchbase;db\nSnowflake|Snowflake Data Cloud|Snowpark;data\nBigQuery|Google BigQuery;data\nAmazon Redshift|Redshift;data\nDatabricks;data\nDelta Lake;data\nUnity Catalog;data\nClickHouse;db\nVector Databases|Vector database|Vector DB;ml\nPinecone;ml\nWeaviate;ml\nMilvus;ml\nChromaDB|~=Chroma;ml\npgvector;ml\nQdrant;ml\nDatabase Design|Database management|Database administration|DBA|Query optimization;db\nData Modeling|Data modelling|Dimensional modeling|Star schema|Kimball;data\n# ---------- data engineering and analytics ----------\nApache Spark|=Spark|PySpark|Spark SQL|Spark Streaming;data\nHadoop|HDFS|MapReduce|YARN|Hadoop ecosystem;data\nHive|Apache Hive|HiveQL;data\nApache Airflow|Airflow;data\n=dbt|dbt Core|dbt Cloud|data build tool;data\nApache Flink|Flink;data\nApache Beam;data\nGoogle Dataflow|Cloud Dataflow;data\nAWS Glue|~=Glue;data\nAzure Data Factory|ADF;data\nInformatica|Informatica PowerCenter|IICS;data\nTalend;data\nSSIS|SQL Server Integration Services;data\nSSRS|SQL Server Reporting Services;bi\nSSAS;bi\nFivetran;data\nStitch Data|~=Stitch;data\nAirbyte;data\nETL|ELT|ETL pipelines|Data pipelines|Data pipeline|Data integration|Data ingestion;data\nData Warehousing|Data warehouse|Data warehouses|DWH|Data lake|Data lakehouse|Lakehouse;data\nData Engineering;data\nData Analysis|Data analytics|Data analyst skills|Analyzing data|Analytical reporting;data\nData Visualization|Data visualisation|Dashboards|Dashboarding|Dashboard development|Reporting dashboards;bi\nData Cleaning|Data cleansing|Data wrangling|Data preparation|Data quality;data\nData Governance|Data stewardship|Master data management|MDM|Data catalog|Data lineage;data\nBig Data;data\nStreaming data|Real-time data|Stream processing;data\nPandas;data\nNumPy;data\nSciPy;data\nMatplotlib;data\nSeaborn;data\nPlotly|~=Dash;data\nJupyter|Jupyter Notebook|JupyterLab;data\nGoogle Colab|Colab;data\nStatistics|Statistical analysis|Descriptive statistics|Inferential statistics|Hypothesis testing|Regression analysis|Probability;data\nA/B Testing|AB testing|A/B tests|Split testing|Experimentation|Multivariate testing;data\nSAS|SAS programming|Base SAS;data\nSPSS|IBM SPSS;data\nStata;data\nAlteryx;data\nKNIME;data\nExcel Modeling|Excel modelling|Financial modelling in Excel;finance\nTableau|Tableau Desktop|Tableau Server|Tableau Prep;bi\nPower BI|PowerBI|Power BI Desktop|DAX|Power Query|M language;bi\nLooker|LookML;bi\nLooker Studio|Google Data Studio|Data Studio;bi\nQlik|QlikView|Qlik Sense;bi\nMetabase;bi\nApache Superset|Superset;bi\nRedash;bi\nDomo;bi\nMicroStrategy;bi\nBusiness Intelligence|BI|BI reporting|BI tools;bi\nKPI Reporting|KPIs|KPI tracking|KPI dashboards|Performance reporting;bi\nProduct Analytics;product\nAmplitude;product\nMixpanel;product\n~=Heap;product\nPostHog;product\nPendo;product\nWeb Analytics;marketing\nAdobe Analytics|Omniture;marketing\nMatomo|Piwik;marketing\n=Excel|=Excel|MS Excel|Microsoft Excel|Advanced Excel|Excel formulas|Spreadsheets;office\nPivot Tables|Pivot tables|PivotTables|Pivot charts;office\nVLOOKUP|XLOOKUP|HLOOKUP|INDEX MATCH|Index/Match;office\nGoogle Sheets|GSheets|Google Spreadsheets;office\nForecasting|Demand forecasting|Time series forecasting|Sales forecasting;data\n# ---------- machine learning and AI ----------\nMachine Learning|=ML|Machine-learning|Supervised learning|Unsupervised learning|Predictive modeling|Predictive modelling;ml\nDeep Learning|Neural networks|Neural Networks|ANN;ml\nCNN|Convolutional neural networks|CNNs;ml\nRNN|LSTM|Recurrent neural networks|RNNs;ml\nNatural Language Processing|NLP|Text mining|Text analytics|Natural language understanding|NLU;ml\nComputer Vision|Image processing|Image recognition|Object detection|Image segmentation|OCR;ml\nTensorFlow|Tensorflow|TF2|TensorFlow Lite|TFLite;ml\nPyTorch|PyTorch Lightning;ml\nKeras;ml\nscikit-learn|sklearn|Scikit learn|Scikit-Learn;ml\nXGBoost|Gradient boosting;ml\nLightGBM;ml\nCatBoost;ml\nHugging Face|HuggingFace|Hugging Face Transformers|Transformers library;ml\nLarge Language Models|LLMs|LLM|Large language model|Foundation models;ml\nGenerative AI|GenAI|Gen AI|Generative artificial intelligence;ml\nArtificial Intelligence|=AI|AI/ML|AI-ML;ml\nPrompt Engineering|Prompt design|Prompting;ml\nRetrieval-Augmented Generation|RAG|Retrieval augmented generation;ml\nAI Agents|Agentic AI|AI agent|LLM agents|Agent frameworks|Multi-agent systems;ml\nModel Context Protocol|MCP server|MCP servers;ml\nLangChain|LangGraph;ml\nLlamaIndex;ml\nOpenAI API|ChatGPT API|GPT-4|GPT-4o|OpenAI;ml\nClaude API|Anthropic API|Anthropic Claude|Claude;ml\nGemini API|Google Gemini|Vertex AI Gemini;ml\nFine-tuning|Fine tuning|Instruction tuning;ml\n=LoRA|PEFT|QLoRA;ml\nRLHF;ml\nEmbeddings|Text embeddings|Semantic search;ml\nMLOps|ML Ops|Model deployment|Model serving|Model monitoring;ml\nMLflow;ml\nKubeflow;ml\nAmazon SageMaker|SageMaker;ml\nVertex AI|Google Vertex AI;ml\nAzure Machine Learning|Azure ML|Azure OpenAI;ml\nReinforcement Learning|~=RL;ml\nTime Series Analysis|Time series|Time-series analysis|ARIMA;ml\n~=Prophet;ml\nRecommendation Systems|Recommender systems|Recommendation engines|Collaborative filtering;ml\nOpenCV;ml\nspaCy;ml\nNLTK;ml\nFeature Engineering|Feature selection;ml\nModel Evaluation|Cross-validation|Hyperparameter tuning;ml\nData Science|Data scientist skills;ml\nSpeech Recognition|ASR|Text to speech;ml\nText-to-Speech|Text to speech|TTS;ml\nYOLO;ml\nONNX;ml\nTensorRT;ml\nCUDA;ml\n# ---------- cloud ----------\nAmazon Web Services|AWS|Amazon AWS|AWS Cloud;cloud\nMicrosoft Azure|Azure|Azure Cloud;cloud\nGoogle Cloud Platform|GCP|Google Cloud;cloud\nAWS EC2|EC2|Amazon EC2;cloud\nAWS S3|Amazon S3|S3;cloud\nAWS Lambda|Lambda functions|~=Lambda;cloud\nAWS ECS|ECS|Fargate|AWS Fargate;cloud\nAWS EKS|EKS|Amazon EKS;cloud\nAWS CloudFormation|CloudFormation;cloud\nAWS IAM|IAM|Identity and Access Management;security\nAWS CloudWatch|CloudWatch;cloud\nAWS RDS|RDS|Amazon RDS|Aurora|Amazon Aurora;cloud\nAWS API Gateway|API Gateway;cloud\nAWS SQS|SQS;cloud\nAWS SNS|SNS;cloud\nAmazon EventBridge|EventBridge;cloud\nAWS CDK|CDK;cloud\nAzure DevOps|Azure Pipelines|VSTS|TFS;devops\nAzure Functions;cloud\nAKS|Azure Kubernetes Service;cloud\nGoogle Kubernetes Engine|GKE;cloud\nCloud Run|Google Cloud Run|Cloud Functions;cloud\nCloudflare|Cloudflare Workers;cloud\nVercel;cloud\nNetlify;cloud\nHeroku;cloud\nDigitalOcean;cloud\nOracle Cloud|OCI|Oracle Cloud Infrastructure;cloud\nIBM Cloud;cloud\nCloud Computing|Cloud infrastructure|Cloud architecture|Cloud services|Cloud platforms|Cloud migration|Cloud-native;cloud\nMulti-cloud|Hybrid cloud;cloud\nVPC|Virtual Private Cloud|Subnets;cloud\n# ---------- devops and infrastructure ----------\nDocker|Docker Compose|Dockerfile;devops\nContainerization|Containerisation|Containers;devops\nKubernetes|K8s|Kubectl;devops\nOpenShift|Red Hat OpenShift;devops\n=Helm|Helm charts;devops\nTerraform;devops\nTerragrunt;devops\nOpenTofu;devops\nAnsible;devops\n~=Chef|Chef Infra;devops\n~=Puppet|Puppet Enterprise;devops\nJenkins|Jenkins pipelines;devops\nGitHub Actions;devops\nGitLab CI|GitLab CI/CD|GitLab;devops\nCircleCI;devops\nTravis CI;devops\nArgo CD|ArgoCD|Argo Workflows;devops\nCI/CD|CI CD|CICD|Continuous integration|Continuous delivery|Continuous deployment|Build pipelines|Release pipelines;devops\nInfrastructure as Code|IaC|Infrastructure-as-code;devops\nLinux|Linux administration|Linux system administration;devops\nUbuntu;devops\nCentOS;devops\nRHEL|Red Hat Linux|Red Hat Enterprise Linux;devops\nDebian;devops\nUnix|Unix administration;devops\nSolaris;devops\n=AIX;devops\nWindows Server|Windows administration;devops\nActive Directory|Group Policy;devops\nPrometheus;devops\nGrafana;devops\nDatadog;devops\nNew Relic;devops\nSplunk;devops\nDynatrace|AppDynamics;devops\nPagerDuty|Opsgenie;devops\nObservability|Monitoring|Logging|Alerting|Distributed tracing;devops\nOpenTelemetry;devops\nSite Reliability Engineering|SRE|SLOs|SLIs|Error budgets|Incident management;devops\nDevOps|Dev Ops|DevSecOps;devops\nGit|Git flow;devops\nVersion Control|Version control|Source control;devops\nGitHub;devops\nBitbucket;devops\nSVN|Subversion;devops\nNetworking|TCP/IP|DNS|DHCP|HTTP|Load balancing|Load balancers|VLAN|LAN|WAN|SD-WAN|Network administration;devops\nCisco|Cisco IOS;devops\nCCNA;devops\nCCNP;devops\nVMware|vSphere|ESXi;devops\nVirtualization;devops\nHyper-V;devops\nService Mesh;devops\nIstio;devops\nEnvoy Proxy|~=Envoy;devops\nLinkerd;devops\nPacker|Vagrant;devops\nBash Automation|Automation scripts|Scripting;devops\nIT Support|Help desk|Helpdesk|Desktop support|Technical support|L1 support|L2 support;cs\nITIL|ITSM|IT service management;devops\nServiceNow;devops\n# ---------- security ----------\nCybersecurity|Cyber security|Information security|InfoSec|IT security;security\nNetwork Security|Firewalls|Firewall|IDS|IPS|IDS/IPS|VPN;security\nPenetration Testing|Pen testing|Pentesting|Ethical hacking|Red teaming|Bug bounty;security\nVulnerability Management|Vulnerability assessment|Vulnerability scanning|VAPT;security\nNessus;security\nQualys;security\nSIEM|Security Information and Event Management;security\nQRadar;security\nMicrosoft Sentinel;security\nArcSight;security\nSOC|Security Operations Center|Security operations|Threat detection|Threat hunting;security\nIncident Response|DFIR|Digital forensics|Forensics;security\nOWASP|OWASP Top 10|Application security|AppSec|Secure coding|SAST|DAST;security\nCloud Security|CSPM|Cloud security posture;security\nIdentity Management|IAM governance;security\nOkta;security\nMicrosoft Entra ID|Azure AD|Entra ID|Azure Active Directory;security\nPrivileged Access Management|Privileged access management|PAM;security\nCyberArk;security\nCryptography|Encryption|PKI|TLS|SSL certificates;security\nThreat Modeling|Risk assessment (security)|STRIDE;security\nZero Trust|Zero trust architecture;security\nEndpoint Security|EDR|Antivirus|XDR;security\nCrowdStrike;security\nSentinelOne;security\nBurp Suite;security\nWireshark;security\nMetasploit;security\nKali Linux;security\nNmap;security\nISO 27001|ISO/IEC 27001|ISMS;security\nSOC 2|SOC2|SOC 2 Type II;security\nNIST|NIST CSF|NIST 800-53;security\nPCI DSS|PCI-DSS|PCI compliance;security\nGDPR|General Data Protection Regulation|Data privacy|Data protection|Privacy compliance;legal\nCCPA;legal\nDPDP Act|=DPDP;legal\nHIPAA|HIPAA compliance;health\nCISSP;security\nCEH|Certified Ethical Hacker;security\nCompTIA Security+|Security+|CompTIA A+|CompTIA Network+;security\nOSCP;security\nCISM|CISA;security\n# ---------- testing and QA ----------\nSelenium|Selenium WebDriver|Selenium Grid;qa\nCypress;qa\nPlaywright;qa\nPuppeteer;qa\nJest|Vitest;qa\nMocha;qa\n~=Chai;qa\n~=Jasmine;qa\n~=Karma;qa\nJUnit|Mockito;qa\npytest|PyTest|unittest;qa\nTestNG;qa\nAppium;qa\nPostman|Newman;qa\nSoapUI|ReadyAPI;qa\nREST Assured|RestAssured;qa\nManual Testing|Manual QA|Functional testing|Regression testing|Smoke testing|Sanity testing|UAT|User acceptance testing|Test cases|Test planning|Test execution;qa\nAutomation Testing|Test automation|Automated testing|QA automation|Automation framework;qa\nPerformance Testing|Load testing|Stress testing;qa\nJMeter|Apache JMeter;qa\nLoadRunner;qa\nGatling;qa\n=k6;qa\nTDD|Test-driven development|Test driven development;qa\nBDD|Behavior-driven development;qa\nCucumber|Gherkin;qa\nSpecFlow;qa\nAPI Testing;qa\nMobile Testing;qa\nQuality Assurance|QA|Software testing|Software quality assurance|SQA|STLC;qa\nBug Tracking|Defect tracking|Defect management;qa\nBugzilla;qa\nISTQB;qa\n# ---------- design ----------\nFigma|FigJam;design\n~=Sketch|Sketch app;design\nAdobe XD|~=XD;design\nInVision;design\nAdobe Photoshop|Photoshop;design\nAdobe Illustrator|Illustrator;design\nAdobe InDesign|InDesign;design\nAdobe After Effects|After Effects;design\nAdobe Premiere Pro|Premiere Pro|~=Premiere;design\nAdobe Lightroom|Lightroom;design\nAdobe Creative Suite|Adobe Creative Cloud|Adobe CC;design\nCorelDRAW|Corel Draw;design\nCanva;design\nFinal Cut Pro|DaVinci Resolve;design\nBlender;design\nCinema 4D|C4D;design\n~=Maya|Autodesk Maya|3ds Max;design\nUI Design|User interface design|UI designer skills|Visual design|Interface design;design\nUX Design|User experience design|User experience|UX;design\nUI/UX|UI UX|UX/UI|UI-UX;design\nProduct Design;design\nUser Research|UX research|User interviews|Usability research|Contextual inquiry;design\nUsability Testing|User testing;design\nWireframing|Wireframes|Low-fidelity;design\nPrototyping|Prototypes|High-fidelity prototypes|Interactive prototypes;design\nDesign Systems|Design system|Component libraries;design\nInteraction Design|IxD|Microinteractions;design\nInformation Architecture|Card sorting;design\nGraphic Design|Graphic designing|Visual communication;design\nMotion Design|Motion graphics|Animation;design\nTypography;design\nBranding Design|Brand identity|Logo design|Visual identity;design\nIllustration|Digital illustration;design\nVideo Editing|Video production;design\nPhotography;design\n3D Modeling|3D modelling|3D design;design\nDesign Thinking|Human-centered design|Human centred design;design\nAccessibility Design|Inclusive design;design\n# ---------- product ----------\nProduct Management|Product manager skills|Product ownership;product\nProduct Strategy|Product vision;product\nProduct Roadmap|Roadmapping|Roadmaps|Roadmap planning;product\nProduct Discovery|Customer discovery|Jobs to be done|JTBD;product\nUser Stories|Acceptance criteria|Backlog grooming|Backlog management|Product backlog;product\nRequirements Gathering|Requirement gathering|Requirements analysis|BRD|FRD|PRD|Business requirements|Functional requirements|Requirements documentation;product\nGo-to-Market Strategy|Go-to-market|GTM|GTM strategy|Product launch|Product launches;product\nMarket Research|Market analysis|Market sizing|Customer research|Consumer research;marketing\nCompetitive Analysis|Competitor analysis|Competitive intelligence|Competitive research;marketing\nOKRs|Objectives and key results|Goal setting;product\nProduct Lifecycle Management|PLM|Product lifecycle;product\nPricing Strategy|Pricing|Monetization;product\nCustomer Journey Mapping|Customer journey|Journey mapping|User journeys|Personas;design\nBusiness Analysis|Business analyst skills|Gap analysis|Process mapping|BPMN|Use cases;product\nStakeholder Management|Stakeholder engagement|Stakeholder communication|Managing stakeholders;soft\n# ---------- project and delivery ----------\nProject Management|Project manager skills|Project planning|Project delivery|Project coordination;pm\nProgram Management|Programme management|PMO;pm\nAgile|Agile methodologies|Agile methodology|Agile development|Agile delivery;pm\nScrum|Scrum framework|Sprint planning|Sprints|Daily standups|Retrospectives;pm\nKanban;pm\nSAFe|Scaled Agile|Scaled Agile Framework;pm\nWaterfall|SDLC|Software development life cycle;pm\nJira|JIRA|Atlassian Jira|Jira Software;pm\nConfluence|Atlassian Confluence;pm\nAsana;pm\nTrello;pm\nMonday.com;pm\nClickUp;pm\n~=Notion|Notion workspace;office\nSmartsheet;pm\nMicrosoft Project|MS Project;pm\nPrimavera P6|Primavera;pm\nPMP|Project Management Professional;pm\nPRINCE2;pm\nCSM|Certified ScrumMaster|Certified Scrum Master;pm\nPSM|Professional Scrum Master;pm\nRisk Management|Risk assessment|Risk mitigation|Risk analysis;pm\nChange Management|Organizational change|Change control;pm\nResource Planning|Resource management|Capacity planning;pm\nHR Management|Human Resource Management|Human Resources Management|HR management|HRM;hr\nBudget Management|Budgeting|Budget planning|Cost control|Cost management;finance\nVendor Management|Vendor relations|Supplier management|Vendor negotiation;ops\nProcess Improvement|Continuous improvement|Process optimization|Business process improvement|Workflow optimization;ops\nSix Sigma|Lean Six Sigma|DMAIC;ops\nSix Sigma Green Belt|Lean Six Sigma Green Belt;ops\nSix Sigma Black Belt|Lean Six Sigma Black Belt;ops\n=Lean|Lean methodology|Lean principles|Kaizen|5S|Value stream mapping;ops\n# ---------- marketing ----------\nDigital Marketing|Online marketing|Internet marketing|Digital marketing strategy;marketing\nSearch Engine Optimization|SEO|On-page SEO|Off-page SEO|Technical SEO|SEO strategy|Keyword research|Link building;marketing\nSearch Engine Marketing|SEM|Paid search|Search ads;marketing\nPay-Per-Click|PPC|Pay per click|PPC campaigns|CPC;marketing\nGoogle Ads|Google AdWords|AdWords|Google Ads Editor;marketing\nPerformance Max|PMax;marketing\nMicrosoft Advertising|Bing Ads|Microsoft Ads;marketing\nMeta Ads|Facebook Ads|Facebook Advertising|Instagram Ads|Meta Business Suite|Facebook Business Manager|Meta Ads Manager|Ads Manager;marketing\nLinkedIn Ads|LinkedIn Campaign Manager|LinkedIn advertising;marketing\nTikTok Ads;marketing\nYouTube Ads|Video ads;marketing\nTwitter Ads|X Ads;marketing\nProgrammatic Advertising|Programmatic|Display advertising|Display ads;marketing\nDV360|Display & Video 360;marketing\nThe Trade Desk;marketing\nGoogle Analytics|GA4|Google Analytics 4|~=GA;marketing\nUniversal Analytics;marketing\nGoogle Tag Manager|GTM container|Tag management|Tagging;marketing\nGoogle Search Console|Search Console|Webmaster Tools;marketing\nGoogle Business Profile|Google My Business|GMB|~=GBP;marketing\nLocal SEO;marketing\nGoogle Merchant Center|Shopping ads|Google Shopping;marketing\nConversion Rate Optimization|CRO|Conversion optimization|Landing page optimization;marketing\nLanding Pages|Landing page design;marketing\nUnbounce;marketing\nInstapage;marketing\nContent Marketing|Content strategy|Content creation|Content planning|Content calendar;marketing\nCopywriting|Ad copy|Copy writing|Copyediting|Copy editing;marketing\nContent Writing|Blog writing|Article writing|Web content writing|Technical writing|Creative writing;marketing\nEmail Marketing|Email campaigns|Newsletters|Drip campaigns|Email automation|Lifecycle marketing|CRM marketing;marketing\nMarketing Automation|Automation workflows|Nurture campaigns|Lead nurturing;marketing\nHubSpot|HubSpot CRM|HubSpot Marketing Hub;marketing\nMarketo|Adobe Marketo;marketing\nMailchimp;marketing\nKlaviyo;marketing\nSalesforce Marketing Cloud|SFMC|ExactTarget|Marketing Cloud;marketing\nPardot|Marketing Cloud Account Engagement;marketing\nBraze;marketing\nIterable;marketing\nCleverTap;marketing\nMoEngage;marketing\nWebEngage;marketing\nSocial Media Marketing|SMM|Social media management|Social media strategy|Social media|Organic social;marketing\nSocial Media Advertising|Paid social|Social ads;marketing\nInfluencer Marketing|Creator partnerships|Influencer outreach;marketing\nAffiliate Marketing|Partner marketing|Affiliate programs;marketing\nPerformance Marketing|Growth marketing|User acquisition|~=UA|Paid acquisition|Paid media|Paid marketing|Media buying;marketing\nDemand Generation|Lead generation|Demand gen|Pipeline generation|MQLs|SQLs;marketing\nAccount-Based Marketing|ABM|Account based marketing;marketing\nProduct Marketing|Product positioning|Positioning|Messaging|Sales enablement;marketing\nBrand Management|Brand strategy|Branding|Brand building|Brand marketing|Brand awareness;marketing\nPublic Relations|Media relations|Press releases|Communications|Corporate communications;marketing\nEvent Marketing|Event management|Trade shows|Webinars;marketing\nCommunity Management|Community building|Community engagement;marketing\nVideo Marketing|YouTube marketing|Video content;marketing\nMarketing Analytics|Marketing attribution|Attribution modeling|Multi-touch attribution|Marketing mix modeling|MMM|ROAS|ROI analysis|CAC|LTV;marketing\nCampaign Management|Campaign planning|Campaign optimization|Multichannel campaigns|Omnichannel marketing|Integrated campaigns;marketing\nMedia Planning|Media buying and planning|Media strategy;marketing\nSEMrush|Semrush;marketing\nAhrefs;marketing\nMoz;marketing\nScreaming Frog;marketing\nHootsuite;marketing\nSprout Social;marketing\n~=Buffer;marketing\nWordPress;web\nWooCommerce;web\nElementor;web\nShopify|Shopify Plus;web\nWebflow;web\n=Wix;web\nSquarespace;web\nE-commerce|Ecommerce|E-commerce management|Online retail|Marketplace management;marketing\nAmazon Seller Central;marketing\nFlipkart Seller Hub;marketing\nCMS|Content management systems;web\nDrupal;web\nJoomla;web\nContentful;web\nStrapi;web\nSanity.io|~=Sanity;web\nMarketing Strategy|Marketing plans|Marketing planning|Integrated marketing;marketing\nCustomer Segmentation|Segmentation|Audience targeting|Targeting|Retargeting|Remarketing;marketing\nCustomer Retention|Retention marketing|Churn reduction|Loyalty programs;marketing\nGrowth Hacking|Viral marketing|Referral programs;marketing\nMobile Marketing|SMS marketing|Push notifications|WhatsApp marketing;marketing\nTrade Marketing|Channel marketing|Retail marketing|Shopper marketing|Merchandising|Visual merchandising;marketing\nUTM Tracking|UTM parameters|Conversion tracking|Pixel tracking|Server-side tracking;marketing\nMeta Pixel|Facebook Pixel;marketing\nConversions API|Meta Conversions API;marketing\nCall Tracking|DNI;marketing\nCallRail;marketing\nMarketing Operations|MOps|Marketing ops;marketing\n# ---------- sales and customer ----------\nB2B Sales|B2B|Enterprise sales|Business-to-business;sales\nB2C Sales|B2C|Retail sales|Consumer sales;sales\nInside Sales|Tele sales|Telesales|Telemarketing;sales\nField Sales|Outside sales|Territory sales|Territory management;sales\nSaaS Sales|Software sales;sales\nSolution Selling|Solution selling|Consultative selling|Value selling;sales\nSPIN Selling|SPIN selling;sales\nMEDDIC|MEDDPICC;sales\nChallenger Sale|Challenger sale|Challenger selling;sales\nBusiness Development|BD|New business development|Partnerships|Strategic partnerships|Alliances;sales\nAccount Management|Key account management|KAM|Client relationship management|Strategic accounts;sales\nSales Prospecting|Prospecting|Cold calling|Cold emailing|Outbound sales|Outbound prospecting|Sales prospecting;sales\nLead Qualification|Lead qualification|Qualifying leads|BANT;sales\nSales Pipeline|Pipeline management|Deal management|Sales cycle|Closing deals;sales\nNegotiation|Negotiation skills|Contract negotiation|Commercial negotiation;soft\nSalesforce|SFDC|Salesforce CRM|Sales Cloud|Salesforce.com;sales\nService Cloud|Salesforce Service Cloud;sales\nCRM|CRM software|Customer relationship management|CRM systems;sales\nZoho CRM|Zoho;sales\nPipedrive;sales\nFreshsales|Freshworks CRM;sales\nMicrosoft Dynamics|Dynamics 365|Dynamics CRM|Dynamics 365 CRM;sales\nSales Operations|Sales ops|Revenue operations|RevOps|Sales enablement tools;sales\nOutreach.io;sales\nSalesloft;sales\n~=Gong|Gong.io;sales\nApollo.io;sales\nZoomInfo;sales\nLinkedIn Sales Navigator|Sales Navigator;sales\nChannel Sales|Channel partners|Distributor management|Dealer management|Distribution management;sales\nUpselling|Cross-selling|Upsell|Cross-sell|Expansion revenue;sales\nRevenue Growth|Revenue targets|Quota attainment|Sales targets|Target achievement;sales\nPre-sales|Presales|Solutions engineering|Sales engineering|Technical sales|Demos|Product demos|RFP|RFPs|Proposals|Proposal writing;sales\nCustomer Success|Client success|Customer onboarding|Adoption|Renewals|Churn management|Net revenue retention|NRR;cs\nCustomer Service|Customer support|Customer care|Client service|Customer experience|CX|Customer satisfaction|CSAT|NPS;cs\nZendesk;cs\nFreshdesk;cs\nIntercom;cs\nCall Center|Contact center|BPO|Voice process|Non-voice process|Chat support|Email support;cs\nTicketing Systems|Ticketing|Ticket management|SLA management;cs\nRetail Management|Store management|Store operations|Point of sale|POS;ops\nHospitality|Hotel management|Front office|Guest relations|Food and beverage|F&B;ops\nReal Estate|Property management|Leasing|Real estate sales;sales\nInsurance|Insurance sales|Underwriting|Claims processing|Claims management;finance\nBanking|Retail banking|Branch banking|Relationship management|Wealth management|Private banking;finance\n# ---------- finance and accounting ----------\nFinancial Analysis|Financial analytics|Financial reporting|Financial statements|Variance analysis|Ratio analysis;finance\nFinancial Modeling|Financial modelling|Three-statement model|3-statement modeling|LBO|LBO modeling;finance\nFP&A|Financial planning and analysis|Financial planning|Corporate finance;finance\nAccounting|Financial accounting|Management accounting|Cost accounting|Accountancy;finance\nBookkeeping|Book keeping|Journal entries|Ledger maintenance;finance\nAccounts Payable|~=AP|Invoice processing|Vendor payments|P2P|Procure to pay;finance\nAccounts Receivable|~=AR|Collections|Billing|Invoicing|O2C|Order to cash|Credit control;finance\nGeneral Ledger|~=GL|GL accounting|Month-end close|Month end closing|Year-end close;finance\nReconciliation|Bank reconciliation|Account reconciliation|Reconciliations|Intercompany reconciliation;finance\nTaxation|Tax|Tax compliance|Tax planning|Tax returns|Direct tax|Indirect tax|Corporate tax;finance\nGST|GST returns|GST compliance|Goods and Services Tax|GSTR;finance\nTDS|TDS returns|Tax deducted at source;finance\nIncome Tax|ITR filing|Income tax returns;finance\nVAT|Sales tax;finance\nAudit|Auditing|Internal audit|Statutory audit|External audit|Tax audit|Audit planning;finance\nIFRS|International Financial Reporting Standards;finance\nGAAP|US GAAP|GAAP accounting;finance\nInd AS|Indian Accounting Standards;finance\n=Tally|Tally ERP|Tally ERP 9|TallyPrime|Tally Prime;finance\nQuickBooks|QuickBooks Online|QBO;finance\nXero;finance\nZoho Books;finance\nSAP FICO|SAP FI|SAP CO|SAP FI/CO|SAP S/4HANA Finance;finance\nSAP|SAP ERP|SAP S/4HANA|S/4HANA|SAP HANA|SAP ECC;ops\nOracle Financials|Oracle EBS|Oracle E-Business Suite|Oracle Fusion|Oracle ERP;finance\nNetSuite|Oracle NetSuite;finance\nERP|ERP systems|Enterprise resource planning;ops\nPayroll|Payroll processing|Payroll management;hr\nTreasury|Treasury management|Cash management|Cash flow management|Cash flow forecasting|Working capital;finance\nValuation|Business valuation|Equity valuation|Company valuation;finance\nDCF|Discounted cash flow|DCF modeling;finance\nMergers and Acquisitions|M&A|Due diligence (financial)|Deal execution;finance\nInvestment Banking|Capital markets|ECM|DCM;finance\nEquity Research|Investment research|Stock analysis|Sector research;finance\nPortfolio Management|Asset management|Investment management|Fund management;finance\nPrivate Equity|Venture capital|~=VC;finance\nCredit Analysis|Credit risk|Credit appraisal|Credit underwriting|Lending;finance\nFinancial Risk Management|Market risk|Operational risk|Liquidity risk|Basel;finance\nCompliance|Regulatory compliance|Compliance management|Policy compliance;legal\nAML|Anti-money laundering|KYC|Know your customer|CDD|EDD|Transaction monitoring|Sanctions screening;finance\nBloomberg Terminal|Bloomberg;finance\nCapital IQ|S&P Capital IQ;finance\nFactSet;finance\nPitchBook;finance\nRefinitiv|Eikon|Refinitiv Eikon;finance\nChartered Accountant|CA Final|ICAI;finance\nCA Intermediate|CA Inter;finance\nCPA|Certified Public Accountant;finance\nCFA|Chartered Financial Analyst|CFA Level 1|CFA Level I|CFA Level 2|CFA Level II|CFA Level 3;finance\nACCA;finance\nCMA|Certified Management Accountant|CMA USA;finance\nFRM|Financial Risk Manager;finance\nCost Analysis|Costing|Cost reduction|Cost optimization|Unit economics;finance\nRevenue Recognition|ASC 606|IFRS 15;finance\nFixed Assets|Fixed asset accounting|Depreciation;finance\nExpense Management|Expense reports|T&E;finance\nFinancial Planning (personal)|Personal finance|Wealth planning|Mutual funds|Stock market|Equity markets|Derivatives|Options trading|Futures;finance\nFintech|Payments|Digital payments|UPI|Payment gateways;finance\nStripe;finance\nRazorpay;finance\nPayPal;finance\nBlockchain|Web3|Smart contracts|Cryptocurrency|Crypto|DeFi|NFT;backend\nEthereum|Solidity;backend\n# ---------- human resources ----------\nRecruitment|Recruiting|End-to-end recruitment|Full-cycle recruiting|Full cycle recruitment|Talent acquisition;hr\nSourcing|Candidate sourcing|Talent sourcing|Boolean search|Headhunting|Executive search;hr\nTechnical Recruiting|Tech recruitment|IT recruitment;hr\nCampus Recruitment|Campus hiring|University recruiting|Graduate recruitment;hr\nInterviewing|Interview scheduling|Candidate screening|Phone screening|Structured interviews;hr\nEmployee Onboarding|Employee onboarding|Onboarding|Induction|Offboarding;hr\nApplicant Tracking Systems|ATS;hr\nGreenhouse ATS;hr\nLever ATS;hr\niCIMS;hr\nTaleo;hr\nSmartRecruiters;hr\n=Workable;hr\nHRIS|HRMS|HR systems|Human resource information system;hr\nWorkday HCM|=Workday|Workday HR;hr\nSAP SuccessFactors|SuccessFactors;hr\nBambooHR;hr\nDarwinbox;hr\nKeka;hr\ngreytHR;hr\nZoho People;hr\nEmployee Relations|Employee grievances|Grievance handling|Disciplinary procedures|Industrial relations;hr\nPerformance Management|Performance appraisals|Performance reviews|Appraisals|KRA|KPI setting;hr\nCompensation and Benefits|C&B|Compensation|Benefits administration|Total rewards|Salary benchmarking;hr\nLearning and Development|L&D|Training and development|Training programs|Corporate training|Learning management;hr\nHR Policies|HR policy|Employee handbook|Policy development;hr\nLabour Law|Labor law|Employment law|Labour laws|Statutory compliance|~=PF|ESIC|Gratuity|Shops and Establishments;hr\nEmployee Engagement|Engagement surveys|Culture building|Employee experience;hr\nHR Analytics|People analytics|Workforce analytics|HR metrics|Attrition analysis;hr\nHR Business Partnering|HRBP|HR business partner;hr\nHR Operations|HR ops|HR administration|Employee lifecycle|Personnel administration;hr\nTalent Management|Succession planning|Career development|Talent development|Workforce planning;hr\nDiversity and Inclusion|DEI|D&I|Diversity equity and inclusion;hr\nEmployer Branding|Recruitment marketing|Candidate experience;hr\nSHRM-CP|SHRM Certified Professional;hr\nSHRM-SCP|SHRM Senior Certified Professional;hr\n=PHR;hr\n=SPHR;hr\nCIPD;hr\n# ---------- operations and supply chain ----------\nSupply Chain Management|Supply chain|SCM|End-to-end supply chain;ops\nLogistics|Logistics management|Transportation management|Freight|Last-mile delivery|Last mile;ops\nProcurement|Purchasing|Strategic sourcing|Sourcing (procurement)|Category management|Spend analysis;ops\nInventory Management|Inventory control|Stock management|Inventory planning|Stock control|Cycle counting;ops\nWarehouse Management|Warehousing|WMS|Warehouse operations|Fulfillment|Fulfilment|Order fulfillment|Picking and packing;ops\nDemand Planning|Supply planning|S&OP|Sales and operations planning|Material requirements planning|MRP|Production planning|Master scheduling;ops\nSAP MM|SAP Materials Management;ops\nSAP SD|SAP Sales and Distribution;ops\nSAP PP|SAP Production Planning;ops\nSAP WM|SAP EWM;ops\nOracle SCM;ops\nOperations Management|Business operations|Day-to-day operations|Operational excellence;ops\nQuality Control|QC|Quality inspection|Inspection;ops\nQuality Management|QMS|Quality management system|Total quality management|TQM|Quality assurance (manufacturing)|CAPA|Root cause analysis|RCA|8D|FMEA;ops\nISO 9001|ISO 14001|ISO 45001|ISO standards;ops\nManufacturing|Production management|Shop floor|Assembly line|Plant operations;ops\nLean Manufacturing|TPM|Total productive maintenance|OEE|JIT|Just in time;ops\nImport Export|EXIM|Import/export|International trade|Foreign trade|Incoterms|Letter of credit;ops\nCustoms|Customs clearance|Customs compliance|HS codes;ops\nFleet Management|Transport operations|Route planning|Route optimization;ops\nFacility Management|Facilities management|Admin and facilities|Office management|Maintenance management;ops\nHealth and Safety|EHS|HSE|Occupational health and safety|OSHA|Workplace safety|Safety management;ops\nContract Management|Contract administration;legal\nOrder Management|Order processing|Sales order processing;ops\nData Entry|Typing|Back office|Back-office operations|MIS|MIS reporting;office\n# ---------- healthcare and life sciences ----------\nPatient Care|Patient management|Patient safety|Bedside care;health\nNursing|Registered nurse|~=RN|Clinical nursing|Ward nursing;health\nCritical Care Nursing|Critical care|Critical care nursing|ICU|ICU nursing|Intensive care|Intensive care unit|CCU|NICU|PICU;health\nEmergency Nursing|Emergency nursing|ER nursing|Emergency department|Trauma nursing;health\nClinical Research|Clinical trials|CRA|Clinical data management|CDM|Clinical operations;health\nGood Clinical Practice|ICH-GCP|ICH GCP;health\nPharmacovigilance|Drug safety|Adverse event reporting;health\nRegulatory Affairs|Regulatory submissions|FDA submissions|CDSCO|EMA submissions;health\nMedical Coding|ICD-10|ICD-10-CM|CPT coding|CPT|HCPCS;health\nCPC Certification|CPC certification|Certified Professional Coder;health\nMedical Billing|Revenue cycle management|RCM|AR calling|Denial management;health\nEHR|EMR|Electronic health records|Electronic medical records;health\nEpic Systems|Epic EHR|Epic EMR|~=Epic;health\nCerner;health\nMeditech;health\nHealthcare Administration|Hospital administration|Healthcare management|Health administration;health\nPharmacy|Pharmacist|Dispensing|Pharmaceutical sales|Medical representative;health\nLaboratory Skills|Lab techniques;health\nPCR|qPCR|RT-PCR;health\nELISA;health\nWestern Blot|Western blot;health\nCell Culture|Cell culture;health\nMicrobiology;health\nMolecular Biology|Molecular biology;health\nBiochemistry;health\nChromatography;health\nHPLC;health\nSpectroscopy;health\nBioinformatics|Genomics|NGS|Sequence analysis;health\nBLS|Basic Life Support|Basic life support;health\nACLS|Advanced Cardiovascular Life Support|Advanced Cardiac Life Support;health\n=PALS|Pediatric Advanced Life Support|Paediatric Advanced Life Support;health\nCPR|Cardiopulmonary resuscitation;health\nFirst Aid|First aid;health\nPhlebotomy;health\nPhysiotherapy|Physical therapy|Rehabilitation;health\nPublic Health|Epidemiology|Biostatistics;health\nMedical Devices|ISO 13485|Medical device regulation|MDR;health\nGMP|Good Manufacturing Practice|cGMP;health\nGLP|Good Laboratory Practice;health\n# ---------- legal ----------\nLegal Research|Case law research|Legal analysis;legal\nContract Drafting|Legal drafting|Contract review;legal\nLitigation|Dispute resolution|Arbitration|Court proceedings|Civil litigation;legal\nCorporate Law|Company law|Corporate governance|Company secretarial|Secretarial compliance;legal\nIntellectual Property|IP law|Trademarks|Patents|Copyright|Patent prosecution|Trademark filing;legal\nLegal Due Diligence|Due diligence;legal\nEmployment Litigation|Labour disputes;legal\nParalegal|Legal assistance|Legal documentation;legal\nCompany Secretary|ICSI;legal\nBanking Law|Securities law|SEBI regulations|RBI regulations|FEMA;legal\n# ---------- education ----------\nTeaching|Lecturing|Classroom teaching;edu\nCurriculum Development|Curriculum design|Syllabus design|Course design;edu\nLesson Planning|Lesson plans;edu\nClassroom Management;edu\nInstructional Design|ADDIE|eLearning development|E-learning;edu\nArticulate Storyline|Articulate 360|~=Storyline;edu\nAdobe Captivate|~=Captivate;edu\nLearning Management Systems|LMS;edu\nMoodle;edu\nCanvas LMS;edu\nBlackboard Learn|~=Blackboard;edu\nGoogle Classroom;edu\nTalentLMS;edu\nTutoring|Mentoring students|Academic coaching;edu\nEducational Technology|EdTech;edu\nStudent Counseling|Career counseling|Admissions counseling;edu\nResearch|Academic research|Research methodology|Literature review|Qualitative research|Quantitative research|Survey design|Thesis;edu\nGrant Writing|Fundraising|Donor relations|Nonprofit management;edu\n# ---------- engineering (non-software) ----------\nAutoCAD|AutoCAD 2D|AutoCAD 3D|AutoCAD Civil 3D|Civil 3D;eng\nSolidWorks|SolidWorks CAD;eng\nCATIA|CATIA V5;eng\nCreo|PTC Creo|Pro/E|Pro Engineer;eng\nSiemens NX|Unigraphics|NX CAD;eng\nFusion 360|Autodesk Fusion 360;eng\nAutodesk Inventor|~=Inventor;eng\nANSYS|ANSYS Fluent;eng\nAbaqus;eng\nFEA|Finite element analysis|Finite Element Analysis;eng\nCFD|Computational fluid dynamics|Computational Fluid Dynamics;eng\nSimulink;eng\nGD&T|Geometric dimensioning and tolerancing;eng\nCAD|CAD design|CAD modeling|CAD/CAM|CAM;eng\nPLC|PLC programming|Siemens PLC|Allen-Bradley|Ladder logic;eng\nSCADA|HMI|DCS;eng\nEmbedded Systems|Embedded C|Embedded software|Firmware|Firmware development|Microcontrollers;eng\nFreeRTOS|RTOS;eng\nARM Cortex|ARM Cortex-M;eng\nSTM32;eng\n~=AVR;eng\n8051 Microcontroller|~8051;eng\nPCB Design|PCB layout|Eagle PCB;eng\nAltium Designer|Altium;eng\nKiCad;eng\nOrCAD;eng\nVLSI|ASIC design|RTL design|Physical design|Static timing analysis|~=STA|~=DFT;eng\nVerilog;eng\nSystemVerilog;eng\nUVM;eng\nVHDL;eng\nFPGA|Xilinx|Intel FPGA;eng\nVivado|Xilinx Vivado;eng\nQuartus|Intel Quartus;eng\nArduino;eng\nRaspberry Pi;eng\nInternet of Things|IoT|IIoT;eng\nMQTT;eng\nZigbee;eng\nLoRaWAN|=LoRa;eng\nRobotics|Motion planning|Industrial robotics;eng\nROS|Robot Operating System;eng\nCNC|CNC programming|CNC machining|G-code;eng\nHVAC|HVAC design|MEP|Mechanical electrical plumbing;eng\nStructural Analysis|Structural engineering|Structural design;eng\nSTAAD Pro|STAAD.Pro;eng\nETABS;eng\nSAP2000;eng\nTekla|Tekla Structures;eng\nRevit;eng\nBIM|Building information modeling|Building Information Modeling;eng\nNavisworks;eng\nCivil Engineering|Construction management|Site engineering|Quantity surveying|Cost estimation|BOQ;eng\nElectrical Engineering|Electrical design|Power systems|Switchgear|Substation|Transformers|Load flow;eng\nETAP;eng\nElectronics|Analog circuits|Digital circuits|Circuit design|Signal processing|RF design|Antenna design;eng\nMechanical Engineering|Machine design|Product development (mechanical)|Thermodynamics|Heat transfer|Fluid mechanics;eng\nAutomotive Engineering|Vehicle dynamics|Powertrain|ADAS|EV|Electric vehicles|Battery management systems|BMS;eng\nAUTOSAR;eng\nCAN Bus|CAN bus;eng\nChemical Engineering|Process engineering|Process design|HAZOP|P&ID;eng\nAspen Plus;eng\nAspen HYSYS|HYSYS;eng\nRenewable Energy|Solar energy|Solar PV|Wind energy|Energy management;eng\nOil and Gas|Petroleum engineering|Drilling|Reservoir engineering;eng\nAerospace Engineering|Avionics|Aerodynamics|Flight systems;eng\nTelecommunications|Telecom|5G|4G LTE|LTE|~=RAN|Network planning|Optical fiber|OSS/BSS;eng\nSurveying|Land surveying;eng\nGIS;eng\nArcGIS;eng\nQGIS;eng\nRemote Sensing|Remote sensing;eng\nMetrology|Calibration|Instrumentation|Control systems;eng\n# ---------- office and general tools ----------\nMicrosoft Office|MS Office|Microsoft Office Suite|Office 365|Microsoft 365|M365;office\nMicrosoft Word|MS Word|~=Word;office\nMicrosoft PowerPoint|PowerPoint|MS PowerPoint|PPT|Presentations (PowerPoint);office\nMicrosoft Outlook|Outlook|MS Outlook;office\nMicrosoft Access|MS Access|~=Access;office\nMicrosoft Teams|MS Teams;office\nSharePoint|SharePoint Online;office\nPower Automate|Microsoft Flow|Power Apps|Power Platform;office\nGoogle Workspace|G Suite|GSuite|Google Docs|Google Slides|Google Drive;office\n~=Slack;office\nZapier;office\nMake.com|Integromat;office\nn8n;office\nIFTTT;office\nWorkflow Automation|Workflow automation|No-code automation;office\nAirtable;office\nGoogle Apps Script|Apps Script;lang\nRPA|Robotic process automation;office\nUiPath;office\nAutomation Anywhere;office\nBlue Prism;office\nDocumentation|Technical documentation|Process documentation|SOPs|Standard operating procedures|Report writing;office\nCalendar Management|Scheduling|Travel arrangements|Diary management|Executive support|Administrative support;office\nBookkeeping Software|Billing software;office\nTranscription|Proofreading|Editing;office\nTranslation|Interpretation|Localization|Localisation;office\n# ---------- soft skills ----------\nCommunication|Communication skills|Verbal communication|Written communication|Excellent communication|Interpersonal skills|Interpersonal communication;soft\nLeadership|Team leadership|People management|Team management|Leading teams|Managing teams|Line management;soft\nTeamwork|Team player|Collaboration|Collaborative|Cross-functional collaboration|Cross-functional teams|Working in teams;soft\nProblem Solving|Problem-solving|Troubleshooting|Debugging|Analytical problem solving;soft\nCritical Thinking|Analytical thinking|Analytical skills|Logical reasoning|Analytical mindset;soft\nTime Management|Prioritization|Prioritisation|Multitasking|Organizational skills|Organisational skills|Meeting deadlines;soft\nPresentation Skills|Presentations|Public speaking|Storytelling|Executive presentations|Data storytelling;soft\nMentoring|Coaching|Mentorship|Training others|Peer mentoring;soft\nAdaptability|Flexibility|Learning agility|Fast learner|Quick learner;soft\nAttention to Detail|Detail-oriented|Detail oriented;soft\nDecision Making|Decision-making|Judgment|Judgement;soft\nConflict Resolution|Conflict management|Mediation;soft\nStrategic Thinking|Strategic planning|Business strategy|Strategy development;soft\nCreativity|Creative thinking|Innovation|Ideation;soft\nEmotional Intelligence|Empathy|Relationship building;soft\nOwnership|Accountability|Self-starter|Proactive|Self-motivated;soft\nCustomer Focus|Client focus|Customer-centric|Customer obsession;soft\nBusiness Acumen|Commercial awareness|Commercial acumen;soft\nRemote Collaboration|Remote work|Distributed teams;soft\nEnglish|Fluent English|English proficiency|Business English;soft\n', pe = "# Shortlist job title knowledge. Sections start with [name].\n[abbrev]\nsr=senior\nsr.=senior\nsnr=senior\njr=junior\njr.=junior\nmgr=manager\nmngr=manager\neng=engineer\nengr=engineer\ndev=developer\ndevs=developers\nswe=software engineer\nsde=software engineer\nsdet=software engineer in test\nqa=quality assurance\nqe=quality engineer\nml=machine learning\nai=artificial intelligence\nui=ui\nux=ux\nhr=human resources\nhrbp=human resources business partner\nbd=business development\nbdm=business development manager\nbde=business development executive\nsdr=sales development representative\nbdr=business development representative\nae=account executive\nam=account manager\ncsm=customer success manager\npmm=product marketing manager\ntpm=technical program manager\nvp=vice president\nsvp=senior vice president\nevp=executive vice president\navp=assistant vice president\ncto=chief technology officer\nceo=chief executive officer\ncfo=chief financial officer\ncoo=chief operating officer\ncmo=chief marketing officer\ncpo=chief product officer\nciso=chief information security officer\nasst=assistant\nassoc=associate\nexec=executive\nadmin=administrator\nops=operations\nmktg=marketing\nacct=accountant\nfe=frontend\nbe=backend\nfullstack=full stack\nfull-stack=full stack\nfront-end=frontend\nback-end=backend\ndevops=devops\nsre=site reliability engineer\ndba=database administrator\nba=business analyst\nmis=mis\nseo=seo\nsem=sem\nppc=ppc\n[roles]\nengineer\ndeveloper\nprogrammer\narchitect\nanalyst\nscientist\nmanager\ndirector\nlead\nhead\nspecialist\nexecutive\nassociate\nconsultant\ndesigner\nadministrator\ncoordinator\nofficer\nintern\ntrainee\napprentice\nassistant\nrepresentative\nadvisor\nadviser\naccountant\nauditor\nrecruiter\nwriter\neditor\nstrategist\nplanner\ntechnician\noperator\nsupervisor\npresident\nfounder\nco-founder\ncofounder\nowner\npartner\nprincipal\nfellow\nresearcher\nteacher\nlecturer\nprofessor\ntutor\ninstructor\ntrainer\nnurse\nphysician\ndoctor\npharmacist\ntherapist\nphysiotherapist\nlawyer\nattorney\ncounsel\nadvocate\nparalegal\nagent\nclerk\ncashier\nbuyer\nmerchandiser\ncontroller\ntreasurer\nactuary\neconomist\nstatistician\ninvestigator\ninspector\nsurveyor\ndraftsman\ndraughtsman\nmachinist\nelectrician\nmechanic\ndriver\npilot\nevangelist\nfreelancer\ncontractor\ntester\nmarketer\ncopywriter\nproducer\njournalist\nphotographer\nvideographer\nanimator\nillustrator\nchef\nreceptionist\nsecretary\nunderwriter\nbanker\nbroker\nsalesperson\ngeneralist\npartner\nsteward\nambassador\ncrew\nmember\nvolunteer\n[seniority]\nintern=intern\ninternship=intern\ntrainee=intern\napprentice=intern\nworking student=intern\nco-op=intern\ngraduate=entry\ngrad=entry\njunior=entry\nentry=entry\nentry-level=entry\nentry level=entry\nfresher=entry\nassociate=entry\ni=entry\n1=entry\nii=mid\n2=mid\nmid=mid\nmid-level=mid\niii=senior\n3=senior\nsenior=senior\niv=lead\n4=lead\nstaff=lead\nprincipal=lead\nlead=lead\nteam lead=lead\ntech lead=lead\ndistinguished=lead\nhead=director\ndirector=director\nsenior director=director\nassociate director=director\nvice president=exec\nsenior vice president=exec\nassistant vice president=director\nchief=exec\nfounder=exec\nco-founder=exec\npresident=exec\n[families]\n# family|phrase  (the longest phrase found in a title wins)\ndata|data scientist\ndata|data science\ndata|data analyst\ndata|data analytics\ndata|data engineer\ndata|data engineering\ndata|data architect\ndata|analytics engineer\ndata|analytics\ndata|business intelligence\ndata|bi developer\ndata|bi analyst\ndata|machine learning\ndata|deep learning\ndata|artificial intelligence\ndata|ai engineer\ndata|ai researcher\ndata|applied scientist\ndata|research scientist\ndata|nlp\ndata|computer vision\ndata|mlops\ndata|statistician\ndata|quantitative analyst\ndata|quant\ndata|data entry\ndata|mis\neng|software engineer\neng|software engineer in test\neng|software developer\neng|software development\neng|developer\neng|programmer\neng|frontend\neng|backend\neng|full stack\neng|web developer\neng|mobile developer\neng|mobile engineer\neng|ios\neng|android\neng|flutter\neng|react\neng|java\neng|python\neng|node\neng|golang\neng|devops\neng|site reliability engineer\neng|platform engineer\neng|infrastructure engineer\neng|cloud engineer\neng|cloud architect\neng|solutions architect\neng|software architect\neng|systems engineer\neng|security engineer\neng|security analyst\neng|cybersecurity\neng|information security\neng|penetration tester\neng|network engineer\neng|network administrator\neng|systems administrator\neng|system administrator\neng|database administrator\neng|it support\neng|it administrator\neng|technical support engineer\neng|support engineer\neng|quality assurance\neng|qa engineer\neng|quality engineer\neng|test engineer\neng|automation engineer\neng|tester\neng|sdet\neng|game developer\neng|blockchain\neng|embedded software\neng|firmware\neng|engineering manager\neng|technical lead\neng|tech lead\neng|chief technology officer\neng|salesforce developer\neng|sap consultant\neng|erp consultant\neng|it consultant\neng|technology consultant\ndesign|designer\ndesign|product designer\ndesign|ux\ndesign|ui\ndesign|user experience\ndesign|user interface\ndesign|ux researcher\ndesign|graphic designer\ndesign|visual designer\ndesign|motion designer\ndesign|interaction designer\ndesign|creative director\ndesign|art director\ndesign|illustrator\ndesign|animator\ndesign|video editor\ndesign|photographer\ndesign|videographer\ndesign|3d artist\nproduct|product manager\nproduct|product owner\nproduct|product management\nproduct|product lead\nproduct|head of product\nproduct|chief product officer\nproduct|product analyst\nproduct|business analyst\nproduct|product operations\npm|project manager\npm|project coordinator\npm|program manager\npm|programme manager\npm|technical program manager\npm|delivery manager\npm|scrum master\npm|agile coach\npm|pmo\nmarketing|marketing\nmarketing|marketer\nmarketing|digital marketing\nmarketing|performance marketing\nmarketing|growth\nmarketing|seo\nmarketing|sem\nmarketing|ppc\nmarketing|paid media\nmarketing|paid search\nmarketing|paid social\nmarketing|social media\nmarketing|content\nmarketing|content writer\nmarketing|copywriter\nmarketing|brand\nmarketing|communications\nmarketing|public relations\nmarketing|pr manager\nmarketing|campaign\nmarketing|email marketing\nmarketing|crm manager\nmarketing|lifecycle\nmarketing|community manager\nmarketing|product marketing\nmarketing|demand generation\nmarketing|events\nmarketing|influencer\nmarketing|media buyer\nmarketing|media planner\nmarketing|chief marketing officer\nmarketing|ecommerce\nmarketing|e-commerce\nsales|sales\nsales|account executive\nsales|account manager\nsales|business development\nsales|sales development representative\nsales|business development representative\nsales|inside sales\nsales|key account\nsales|relationship manager\nsales|territory manager\nsales|channel manager\nsales|partnerships\nsales|pre-sales\nsales|presales\nsales|solutions engineer\nsales|sales engineer\nsales|telesales\nsales|leasing consultant\nsales|real estate agent\nsales|insurance agent\ncs|customer success\ncs|customer support\ncs|customer service\ncs|customer experience\ncs|client services\ncs|support specialist\ncs|support representative\ncs|help desk\ncs|call center\ncs|technical support\ncs|implementation\ncs|onboarding specialist\nfinance|finance\nfinance|financial analyst\nfinance|financial\nfinance|accountant\nfinance|accounting\nfinance|accounts\nfinance|auditor\nfinance|audit\nfinance|tax\nfinance|controller\nfinance|treasury\nfinance|fp&a\nfinance|investment\nfinance|investment banking\nfinance|equity research\nfinance|credit analyst\nfinance|risk analyst\nfinance|underwriter\nfinance|actuary\nfinance|payroll\nfinance|bookkeeper\nfinance|chartered accountant\nfinance|chief financial officer\nfinance|banker\nfinance|wealth\nfinance|portfolio manager\nfinance|compliance analyst\nfinance|kyc\nfinance|aml\nhr|human resources\nhr|recruiter\nhr|recruitment\nhr|recruiting\nhr|talent acquisition\nhr|talent\nhr|people operations\nhr|people partner\nhr|human resources business partner\nhr|hr generalist\nhr|compensation\nhr|learning and development\nhr|training manager\nhr|payroll specialist\nops|operations\nops|operations manager\nops|supply chain\nops|logistics\nops|procurement\nops|purchasing\nops|buyer\nops|inventory\nops|warehouse\nops|fulfillment\nops|planner\nops|demand planner\nops|office manager\nops|administrator\nops|administrative\nops|executive assistant\nops|personal assistant\nops|receptionist\nops|facilities\nops|store manager\nops|retail\nops|hospitality\nops|front desk\nops|chief operating officer\nops|quality control\nops|quality manager\nops|production manager\nops|plant manager\nops|safety\nops|ehs\nops|property manager\nops|community manager property\nlegal|legal\nlegal|lawyer\nlegal|attorney\nlegal|counsel\nlegal|advocate\nlegal|paralegal\nlegal|company secretary\nlegal|compliance\nlegal|contracts manager\nhealth|nurse\nhealth|physician\nhealth|doctor\nhealth|medical\nhealth|clinical\nhealth|pharmacist\nhealth|pharmacy\nhealth|therapist\nhealth|physiotherapist\nhealth|healthcare\nhealth|dentist\nhealth|dental\nhealth|lab technician\nhealth|laboratory\nhealth|radiologist\nhealth|medical coder\nhealth|medical representative\nedu|teacher\nedu|lecturer\nedu|professor\nedu|tutor\nedu|instructor\nedu|teaching\nedu|curriculum\nedu|instructional designer\nedu|academic\nedu|education\nedu|principal teacher\nedu|counselor\nhw|mechanical engineer\nhw|civil engineer\nhw|electrical engineer\nhw|electronics engineer\nhw|chemical engineer\nhw|hardware engineer\nhw|embedded engineer\nhw|vlsi\nhw|design engineer\nhw|structural engineer\nhw|site engineer\nhw|manufacturing engineer\nhw|process engineer\nhw|production engineer\nhw|maintenance engineer\nhw|instrumentation engineer\nhw|automotive engineer\nhw|aerospace engineer\nhw|robotics engineer\nhw|field engineer\nhw|service engineer\nhw|project engineer\nhw|quality engineer manufacturing\nhw|cad\nhw|draftsman\nhw|technician\nresearch|researcher\nresearch|research associate\nresearch|research assistant\nresearch|postdoctoral\nresearch|postdoc\nresearch|phd\nconsult|consultant\nconsult|management consultant\nconsult|strategy consultant\nconsult|strategy\nconsult|business consultant\nconsult|advisory\nexec|chief executive officer\nexec|founder\nexec|co-founder\nexec|general manager\nexec|managing director\n", he = "# Shortlist places. [countries] CC|Name|aliases;area   [states] CODE|Name|aliases;CC   [cities] Name|aliases;CC;STATE\n# Areas: in us ca uk eu apac mea latam\n[countries]\nIN|India|Bharat|IND;in\nUS|United States|USA|U.S.|U.S.A.|United States of America|America|US;us\nCA|Canada|CAN;ca\nGB|United Kingdom|UK|U.K.|Great Britain|Britain|England|Scotland|Wales|Northern Ireland|GBR;uk\nIE|Ireland|Republic of Ireland;eu\nDE|Germany|Deutschland|DEU;eu\nFR|France|FRA;eu\nNL|Netherlands|The Netherlands|Holland|NLD;eu\nBE|Belgium;eu\nLU|Luxembourg;eu\nCH|Switzerland|Schweiz|Suisse;eu\nAT|Austria|\xD6sterreich;eu\nES|Spain|Espa\xF1a;eu\nPT|Portugal;eu\nIT|Italy|Italia;eu\nSE|Sweden|Sverige;eu\nNO|Norway|Norge;eu\nDK|Denmark|Danmark;eu\nFI|Finland|Suomi;eu\nIS|Iceland;eu\nPL|Poland|Polska;eu\nCZ|Czech Republic|Czechia;eu\nSK|Slovakia;eu\nHU|Hungary;eu\nRO|Romania;eu\nBG|Bulgaria;eu\nGR|Greece;eu\nHR|Croatia;eu\nSI|Slovenia;eu\nRS|Serbia;eu\nBA|Bosnia and Herzegovina|Bosnia;eu\nMK|North Macedonia|Macedonia;eu\nAL|Albania;eu\nME|Montenegro;eu\nEE|Estonia;eu\nLV|Latvia;eu\nLT|Lithuania;eu\nUA|Ukraine;eu\nMD|Moldova;eu\nBY|Belarus;eu\nCY|Cyprus;eu\nMT|Malta;eu\nTR|Turkey|T\xFCrkiye|Turkiye;eu\nGE|Georgia (country)|Tbilisi Georgia;eu\nAM|Armenia;eu\nAZ|Azerbaijan;eu\nCN|China|PRC|Mainland China;apac\nHK|Hong Kong|Hong Kong SAR;apac\nTW|Taiwan;apac\nJP|Japan;apac\nKR|South Korea|Korea|Republic of Korea;apac\nSG|Singapore;apac\nMY|Malaysia;apac\nTH|Thailand;apac\nVN|Vietnam|Viet Nam;apac\nPH|Philippines;apac\nID|Indonesia;apac\nAU|Australia;apac\nNZ|New Zealand;apac\nBD|Bangladesh;apac\nLK|Sri Lanka;apac\nPK|Pakistan;apac\nNP|Nepal;apac\nBT|Bhutan;apac\nMV|Maldives;apac\nMM|Myanmar;apac\nKH|Cambodia;apac\nMN|Mongolia;apac\nKZ|Kazakhstan;apac\nUZ|Uzbekistan;apac\nAE|United Arab Emirates|UAE|U.A.E.|Emirates;mea\nSA|Saudi Arabia|KSA;mea\nQA|Qatar;mea\nKW|Kuwait;mea\nBH|Bahrain;mea\nOM|Oman;mea\nIL|Israel;mea\nEG|Egypt;mea\nJO|Jordan;mea\nLB|Lebanon;mea\nMA|Morocco;mea\nTN|Tunisia;mea\nDZ|Algeria;mea\nNG|Nigeria;mea\nKE|Kenya;mea\nZA|South Africa|RSA;mea\nGH|Ghana;mea\nET|Ethiopia;mea\nUG|Uganda;mea\nTZ|Tanzania;mea\nRW|Rwanda;mea\nCI|Ivory Coast|C\xF4te d'Ivoire;mea\nSN|Senegal;mea\nCM|Cameroon;mea\nZW|Zimbabwe;mea\nZM|Zambia;mea\nMU|Mauritius;mea\nIQ|Iraq;mea\nMX|Mexico|M\xE9xico;latam\nBR|Brazil|Brasil;latam\nAR|Argentina;latam\nCL|Chile;latam\nCO|Colombia;latam\nPE|Peru|Per\xFA;latam\nUY|Uruguay;latam\nPY|Paraguay;latam\nBO|Bolivia;latam\nEC|Ecuador;latam\nVE|Venezuela;latam\nCR|Costa Rica;latam\nPA|Panama;latam\nGT|Guatemala;latam\nDO|Dominican Republic;latam\nSV|El Salvador;latam\nHN|Honduras;latam\nNI|Nicaragua;latam\nJM|Jamaica;latam\nPR|Puerto Rico;us\nRU|Russia|Russian Federation;eu\nIR|Iran;mea\nSY|Syria;mea\nCU|Cuba;latam\nKP|North Korea|DPRK;apac\nSC|Seychelles;mea\nAF|Afghanistan;apac\nSD|Sudan;mea\nLY|Libya;mea\nYE|Yemen;mea\nTT|Trinidad and Tobago;latam\n[states]\nAL|Alabama;US\nAK|Alaska;US\nAZ|Arizona;US\nAR|Arkansas;US\nCA|California;US\nCO|Colorado;US\nCT|Connecticut;US\nDE|Delaware;US\nDC|District of Columbia|Washington DC|Washington D.C.;US\nFL|Florida;US\nGA|Georgia;US\nHI|Hawaii;US\nID|Idaho;US\nIL|Illinois;US\nIN|Indiana;US\nIA|Iowa;US\nKS|Kansas;US\nKY|Kentucky;US\nLA|Louisiana;US\nME|Maine;US\nMD|Maryland;US\nMA|Massachusetts;US\nMI|Michigan;US\nMN|Minnesota;US\nMS|Mississippi;US\nMO|Missouri;US\nMT|Montana;US\nNE|Nebraska;US\nNV|Nevada;US\nNH|New Hampshire;US\nNJ|New Jersey;US\nNM|New Mexico;US\nNY|New York State;US\nNC|North Carolina;US\nND|North Dakota;US\nOH|Ohio;US\nOK|Oklahoma;US\nOR|Oregon;US\nPA|Pennsylvania;US\nRI|Rhode Island;US\nSC|South Carolina;US\nSD|South Dakota;US\nTN|Tennessee;US\nTX|Texas;US\nUT|Utah;US\nVT|Vermont;US\nVA|Virginia;US\nWA|Washington State|Washington;US\nWV|West Virginia;US\nWI|Wisconsin;US\nWY|Wyoming;US\nON|Ontario;CA\nQC|Quebec|Qu\xE9bec;CA\nBC|British Columbia;CA\nAB|Alberta;CA\nMB|Manitoba;CA\nSK|Saskatchewan;CA\nNS|Nova Scotia;CA\nNB|New Brunswick;CA\nNL|Newfoundland and Labrador|Newfoundland;CA\nKA|Karnataka;IN\nMH|Maharashtra;IN\nTS|Telangana;IN\nTN|Tamil Nadu;IN\nDL|Delhi NCR|NCR|Delhi National Capital Region;IN\nHR|Haryana;IN\nUP|Uttar Pradesh;IN\nWB|West Bengal;IN\nGJ|Gujarat;IN\nKL|Kerala;IN\nRJ|Rajasthan;IN\nAS|Assam;IN\nOD|Odisha|Orissa;IN\nPB|Punjab;IN\nMP|Madhya Pradesh;IN\nAP|Andhra Pradesh;IN\nBR|Bihar;IN\nJH|Jharkhand;IN\nCG|Chhattisgarh;IN\nGA|Goa;IN\nUK|Uttarakhand;IN\nHP|Himachal Pradesh;IN\nJK|Jammu and Kashmir;IN\nNSW|New South Wales;AU\nVIC|Victoria;AU\nQLD|Queensland;AU\nWA|Western Australia;AU\nSA|South Australia;AU\nACT|Australian Capital Territory;AU\n[cities]\nBengaluru|Bangalore|Bengalore|Banglore;IN;KA\nMumbai|Bombay|Navi Mumbai|Thane;IN;MH\nDelhi|New Delhi;IN;DL\nGurugram|Gurgaon;IN;HR\nNoida|Greater Noida;IN;UP\nHyderabad|Secunderabad;IN;TS\nChennai|Madras;IN;TN\nPune;IN;MH\nKolkata|Calcutta;IN;WB\nAhmedabad|Gandhinagar;IN;GJ\nJaipur;IN;RJ\nKochi|Cochin|Ernakulam;IN;KL\nThiruvananthapuram|Trivandrum|Technopark;IN;KL\nCoimbatore;IN;TN\nIndore;IN;MP\nChandigarh|Mohali|Panchkula;IN;PB\nGuwahati;IN;AS\nBhubaneswar;IN;OD\nNagpur;IN;MH\nLucknow;IN;UP\nVadodara|Baroda;IN;GJ\nSurat;IN;GJ\nMysuru|Mysore;IN;KA\nMangaluru|Mangalore;IN;KA\nVisakhapatnam|Vizag;IN;AP\nVijayawada;IN;AP\nMadurai;IN;TN\nBhopal;IN;MP\nPatna;IN;BR\nRanchi;IN;JH\nRaipur;IN;CG\nDehradun;IN;UK\nNashik;IN;MH\nAurangabad;IN;MH\nGoa|Panaji;IN;GA\nLudhiana;IN;PB\nAmritsar;IN;PB\nKanpur;IN;UP\nVaranasi;IN;UP\nAgra;IN;UP\nFaridabad;IN;HR\nGhaziabad;IN;UP\nHubli|Hubballi;IN;KA\nTrichy|Tiruchirappalli;IN;TN\nSalem;IN;TN\nJodhpur;IN;RJ\nUdaipur;IN;RJ\nShillong;IN;\nDibrugarh;IN;AS\nJorhat;IN;AS\nSilchar;IN;AS\nTezpur;IN;AS\nImphal;IN;\nAgartala;IN;\nSiliguri;IN;WB\nJamshedpur;IN;JH\nCuttack;IN;OD\nNew York|New York City|NYC|Manhattan|Brooklyn;US;NY\nSan Francisco|SF|San Francisco Bay Area|Bay Area|SF Bay Area;US;CA\nSan Jose;US;CA\nPalo Alto;US;CA\nMountain View;US;CA\nSunnyvale;US;CA\nMenlo Park;US;CA\nSanta Clara;US;CA\nRedwood City;US;CA\nCupertino;US;CA\nSan Mateo;US;CA\nOakland;US;CA\nBerkeley;US;CA\nLos Angeles|LA;US;CA\nSanta Monica;US;CA\nIrvine;US;CA\nSan Diego;US;CA\nSacramento;US;CA\nSeattle;US;WA\nBellevue;US;WA\nRedmond;US;WA\nKirkland;US;WA\nAustin;US;TX\nDallas;US;TX\nHouston;US;TX\nSan Antonio;US;TX\nFort Worth;US;TX\nPlano;US;TX\nBoston;US;MA\nCambridge MA;US;MA\nChicago;US;IL\nDenver;US;CO\nBoulder;US;CO\nAtlanta;US;GA\nMiami;US;FL\nOrlando;US;FL\nTampa;US;FL\nJacksonville;US;FL\nWashington|Washington DC;US;DC\nArlington;US;VA\nReston;US;VA\nMcLean;US;VA\nBaltimore;US;MD\nPhiladelphia;US;PA\nPittsburgh;US;PA\nPhoenix;US;AZ\nScottsdale;US;AZ\nTempe;US;AZ\nSalt Lake City|Lehi;US;UT\nPortland;US;OR\nMinneapolis;US;MN\nDetroit;US;MI\nAnn Arbor;US;MI\nColumbus;US;OH\nCleveland;US;OH\nCincinnati;US;OH\nNashville;US;TN\nCharlotte;US;NC\nRaleigh|Durham|Research Triangle;US;NC\nLas Vegas;US;NV\nSt. Louis|Saint Louis;US;MO\nKansas City;US;MO\nIndianapolis;US;IN\nMilwaukee;US;WI\nNew Orleans;US;LA\nNewark;US;NJ\nJersey City;US;NJ\nPrinceton;US;NJ\nHoboken;US;NJ\nStamford;US;CT\nHuntsville;US;AL\nToronto;CA;ON\nOttawa;CA;ON\nWaterloo|Kitchener;CA;ON\nMississauga;CA;ON\nVancouver;CA;BC\nMontreal|Montr\xE9al;CA;QC\nCalgary;CA;AB\nEdmonton;CA;AB\nWinnipeg;CA;MB\nHalifax;CA;NS\nQuebec City;CA;QC\nLondon;GB;\nManchester;GB;\nBirmingham;GB;\nEdinburgh;GB;\nGlasgow;GB;\nBristol;GB;\nLeeds;GB;\nCambridge;GB;\nOxford;GB;\nBelfast;GB;\nCardiff;GB;\nReading;GB;\nNewcastle;GB;\nSheffield;GB;\nNottingham;GB;\nLiverpool;GB;\nBrighton;GB;\nDublin;IE;\nCork;IE;\nGalway;IE;\nBerlin;DE;\nMunich|M\xFCnchen;DE;\nHamburg;DE;\nFrankfurt|Frankfurt am Main;DE;\nCologne|K\xF6ln;DE;\nStuttgart;DE;\nD\xFCsseldorf|Dusseldorf;DE;\nLeipzig;DE;\nParis;FR;\nLyon;FR;\nToulouse;FR;\nMarseille;FR;\nNice;FR;\nAmsterdam;NL;\nRotterdam;NL;\nUtrecht;NL;\nEindhoven;NL;\nThe Hague|Den Haag;NL;\nBrussels|Bruxelles;BE;\nAntwerp;BE;\nZurich|Z\xFCrich;CH;\nGeneva|Gen\xE8ve;CH;\nBasel;CH;\nLausanne;CH;\nVienna|Wien;AT;\nMadrid;ES;\nBarcelona;ES;\nValencia;ES;\nM\xE1laga|Malaga;ES;\nLisbon|Lisboa;PT;\nPorto;PT;\nMilan|Milano;IT;\nRome|Roma;IT;\nTurin|Torino;IT;\nStockholm;SE;\nGothenburg|G\xF6teborg;SE;\nMalm\xF6|Malmo;SE;\nOslo;NO;\nCopenhagen|K\xF8benhavn;DK;\nHelsinki;FI;\nWarsaw|Warszawa;PL;\nKrak\xF3w|Krakow;PL;\nWroc\u0142aw|Wroclaw;PL;\nGda\u0144sk|Gdansk;PL;\nPrague|Praha;CZ;\nBrno;CZ;\nBudapest;HU;\nBucharest|Bucure\u0219ti;RO;\nCluj-Napoca|Cluj;RO;\nSofia;BG;\nAthens;GR;\nZagreb;HR;\nBelgrade;RS;\nTallinn;EE;\nRiga;LV;\nVilnius;LT;\nKyiv|Kiev;UA;\nLviv;UA;\nIstanbul;TR;\nAnkara;TR;\nLimassol;CY;\nValletta;MT;\nLuxembourg City;LU;\nSingapore City;SG;\nTokyo;JP;\nOsaka;JP;\nSeoul;KR;\nBeijing;CN;\nShanghai;CN;\nShenzhen;CN;\nHangzhou;CN;\nGuangzhou;CN;\nTaipei;TW;\nKuala Lumpur;MY;\nPenang;MY;\nBangkok;TH;\nHo Chi Minh City|Saigon;VN;\nHanoi;VN;\nManila|Makati|Taguig;PH;\nCebu;PH;\nJakarta;ID;\nBali;ID;\nSydney;AU;NSW\nMelbourne;AU;VIC\nBrisbane;AU;QLD\nPerth;AU;WA\nAdelaide;AU;SA\nCanberra;AU;ACT\nAuckland;NZ;\nWellington;NZ;\nDhaka;BD;\nColombo;LK;\nKarachi;PK;\nLahore;PK;\nIslamabad;PK;\nKathmandu;NP;\nDubai;AE;\nAbu Dhabi;AE;\nSharjah;AE;\nRiyadh;SA;\nJeddah;SA;\nDoha;QA;\nKuwait City;KW;\nManama;BH;\nMuscat;OM;\nTel Aviv|Tel Aviv-Yafo;IL;\nJerusalem;IL;\nHaifa;IL;\nCairo;EG;\nAmman;JO;\nCasablanca;MA;\nLagos;NG;\nAbuja;NG;\nNairobi;KE;\nCape Town;ZA;\nJohannesburg;ZA;\nAccra;GH;\nKigali;RW;\nMexico City|CDMX|Ciudad de M\xE9xico;MX;\nGuadalajara;MX;\nMonterrey;MX;\nS\xE3o Paulo|Sao Paulo;BR;\nRio de Janeiro;BR;\nBelo Horizonte;BR;\nBuenos Aires;AR;\nSantiago;CL;\nBogot\xE1|Bogota;CO;\nMedell\xEDn|Medellin;CO;\nLima;PE;\nMontevideo;UY;\nSan Jos\xE9 Costa Rica;CR;\nPanama City;PA;\n";

  // src/core/text.ts
  var fe = /\.?[\p{L}\p{N}](?:[\p{L}\p{N}+#]|[.\-/&'](?=[\p{L}\p{N}]))*[+#]*/gu;
  function _(e) {
    let n = [];
    fe.lastIndex = 0;
    let t;
    for (; t = fe.exec(e); ) {
      let a = t[0];
      n.push({ n: a.toLowerCase(), r: a, start: t.index, end: t.index + a.length });
    }
    return n;
  }
  var on = new Set(
    "a an and are as at be but by for from has have i in into is it its of on or our so that the their them they this to was we were will with you your us who what when where which while within without can may must should would could about above across after all also am any been being both each few more most other over own same such than then there these those through under until up very via do does did done etc per not no nor only out off once just too here how why if else because between during before against among around upon able ability strong excellent good great experience experienced years year work working role team teams job position candidate candidates company including include includes using use used new well like help ensure across ideal required requirements preferred plus bonus skills skill knowledge understanding proven demonstrated track record familiarity familiar hands-on minimum least responsibilities qualifications looking join opportunity successful key etc. e.g i.e. based".split(/\s+/)
  );
  function H(e) {
    return e.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  // src/core/kb.ts
  var be = null;
  function A() {
    return be || (be = ln());
  }
  function we(e) {
    return e.split("\n").map((n) => n.trim()).filter((n) => n && !n.startsWith("#"));
  }
  function ye(e) {
    let n = /* @__PURE__ */ new Map(), t = "";
    for (let a of we(e)) {
      let i = a.match(/^\[(\w+)\]$/);
      i ? (t = i[1], n.set(t, [])) : t && n.get(t).push(a);
    }
    return n;
  }
  function ln() {
    let e = [], n = /* @__PURE__ */ new Map(), t = { next: /* @__PURE__ */ new Map(), hits: [] }, a = (l, u) => {
      let f = l, g = !1, p = !1;
      for (; f[0] === "~" || f[0] === "="; )
        f[0] === "~" ? g = !0 : p = !0, f = f.slice(1);
      if (f = f.replace(/\s*\([^)]*\)\s*/g, " ").trim(), !f) return;
      let y = /* @__PURE__ */ new Set([f]);
      f.includes("-") && !p && y.add(f.replace(/-/g, " "));
      for (let m of y) {
        let v = _(m);
        if (!v.length) continue;
        let R = t;
        for (let x of v) {
          let O = R.next.get(x.n);
          O || (O = { next: /* @__PURE__ */ new Map(), hits: [] }, R.next.set(x.n, O)), R = O;
        }
        R.hits.some((x) => x.skill === u && (x.raw ? 1 : 0) == (p ? 1 : 0)) || R.hits.push({ skill: u, raw: p ? v.map((x) => x.r) : null, listOnly: g, len: v.length });
      }
    };
    for (let l of we(ge)) {
      let u = l.lastIndexOf(";");
      if (u < 0) continue;
      let f = l.slice(u + 1).trim(), g = l.slice(0, u).split("|").map((m) => m.trim()).filter(Boolean);
      if (!g.length) continue;
      let p = g[0].replace(/^[~=]+/, ""), y = e.length;
      e.push({ id: y, name: p, cat: f }), n.set(p.toLowerCase(), y);
      for (let m of g) a(m, y);
    }
    let i = ye(pe), r = /* @__PURE__ */ new Map();
    for (let l of i.get("abbrev") || []) {
      let u = l.indexOf("=");
      u > 0 && r.set(l.slice(0, u).trim().toLowerCase(), l.slice(u + 1).trim().toLowerCase());
    }
    let c = new Set((i.get("roles") || []).map((l) => l.toLowerCase())), d = /* @__PURE__ */ new Map();
    for (let l of i.get("seniority") || []) {
      let u = l.indexOf("=");
      u > 0 && d.set(l.slice(0, u).trim().toLowerCase(), l.slice(u + 1).trim());
    }
    let s = [];
    for (let l of i.get("families") || []) {
      let u = l.indexOf("|");
      u < 0 || s.push({ family: l.slice(0, u).trim(), tokens: l.slice(u + 1).trim().toLowerCase().split(/\s+/) });
    }
    s.sort((l, u) => u.tokens.length - l.tokens.length);
    let h = ye(he), w = /* @__PURE__ */ new Map(), C = /* @__PURE__ */ new Map();
    for (let l of h.get("countries") || []) {
      let [u, f] = l.split(";"), g = u.split("|").map((y) => y.trim()), p = g[0];
      w.set(p, { cc: p, name: g[1], area: f.trim() });
      for (let y of g.slice(1)) C.set(y.toLowerCase().replace(/\./g, ""), p);
      C.set(g[1].toLowerCase(), p);
    }
    let o = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map();
    for (let l of h.get("states") || []) {
      let [u, f] = l.split(";"), g = u.split("|").map((m) => m.trim()), p = { cc: f.trim(), code: g[0], name: g[1] };
      for (let m of g.slice(1)) o.set(m.toLowerCase(), p);
      let y = b.get(g[0]) || [];
      y.push(p), b.set(g[0], y);
    }
    let S = /* @__PURE__ */ new Map(), k = 1;
    for (let l of h.get("cities") || []) {
      let [u, f, g] = l.split(";"), p = u.split("|").map((m) => m.trim()), y = { name: p[0], cc: f.trim(), state: g && g.trim() ? g.trim() : void 0 };
      for (let m of p) {
        let v = m.toLowerCase();
        S.has(v) || S.set(v, y), k = Math.max(k, v.split(/\s+/).length);
      }
    }
    return {
      skills: e,
      skillByName: n,
      trie: t,
      abbrev: r,
      roles: c,
      seniority: d,
      families: s,
      countries: w,
      countryByName: C,
      states: o,
      stateCodes: b,
      cities: S,
      cityTokensMax: k
    };
  }
  function N(e) {
    var n, t;
    return (t = (n = A().skills[e]) == null ? void 0 : n.name) != null ? t : "";
  }

  // src/core/reach.ts
  var Se = {
    "@APAC": { label: "Asia Pacific", areas: ["apac", "in"] },
    "@ASIA": { label: "Asia", areas: ["apac", "in"] },
    "@SASIA": { label: "South Asia", areas: ["in", "apac"], members: ["IN", "PK", "BD", "LK", "NP", "BT", "MV", "AF"] },
    "@SEA": { label: "Southeast Asia", areas: ["apac"], members: ["SG", "MY", "ID", "TH", "VN", "PH", "MM", "KH"] },
    "@EASIA": { label: "East Asia", areas: ["apac"], members: ["CN", "JP", "KR", "TW", "HK", "MN", "KP"] },
    "@CASIA": { label: "Central Asia", areas: ["apac"], members: ["KZ", "UZ"] },
    "@ANZ": { label: "Australia and New Zealand", areas: ["apac"], members: ["AU", "NZ"] },
    "@IMEA": { label: "India, Middle East and Africa", areas: ["in", "mea"] },
    "@EMEA": { label: "EMEA", areas: ["uk", "eu", "mea"] },
    "@EUROPE": { label: "Europe", areas: ["uk", "eu"] },
    "@EU": { label: "the EU", areas: ["eu"] },
    "@DACH": { label: "DACH", areas: ["eu"], members: ["DE", "AT", "CH"] },
    "@NORDICS": { label: "the Nordics", areas: ["eu"], members: ["SE", "NO", "DK", "FI", "IS"] },
    "@BENELUX": { label: "Benelux", areas: ["eu"], members: ["BE", "NL", "LU"] },
    "@MEA": { label: "the Middle East and Africa", areas: ["mea"] },
    "@GCC": { label: "the Gulf", areas: ["mea"], members: ["AE", "SA", "QA", "KW", "BH", "OM"] },
    "@NA": { label: "North America", areas: ["us", "ca"], members: ["US", "CA", "PR"] },
    "@AMER": { label: "the Americas", areas: ["us", "ca", "latam"] },
    "@LATAM": { label: "Latin America", areas: ["latam"] }
  }, G = null;
  function ke(e) {
    if (!G) {
      G = /* @__PURE__ */ new Map();
      let n = A(), t = (a) => new Set(Array.from(n.countries.values()).filter((i) => a.includes(i.area)).map((i) => i.cc));
      for (let [a, i] of Object.entries(Se)) {
        let r = i.members ? new Set(i.members) : t(i.areas);
        a === "@ASIA" && (r = new Set(Array.from(r).filter((c) => !["AU", "NZ"].includes(c)))), a === "@EU" && (r = new Set(Array.from(r).filter((c) => !["GB", "CH", "NO", "IS", "UA", "MD", "BY", "RS", "BA", "MK", "AL", "ME", "TR", "GE", "AM", "AZ", "RU"].includes(c)))), G.set(a, r);
      }
    }
    return G.get(e) || /* @__PURE__ */ new Set();
  }
  function Ae(e, n) {
    for (let t of e) {
      if (t === "*") return !0;
      if (t[0] === "@") {
        let a = ke(t);
        if (n.some((i) => a.has(i))) return !0;
      } else if (n.includes(t)) return !0;
    }
    return !1;
  }
  function ve(e, n) {
    return !e || !e.length ? !1 : e.some((t) => t === n || t[0] === "@" && ke(t).has(n));
  }
  function Q(e) {
    if (!e.length) return "";
    if (e.includes("*")) return "anywhere";
    let n = A(), t = e.map((a) => {
      var i, r;
      return a[0] === "@" ? ((i = Se[a]) == null ? void 0 : i.label) || a : a === "US" ? "US" : a === "GB" ? "UK" : ((r = n.countries.get(a)) == null ? void 0 : r.name) || a;
    });
    return t.length === 1 ? t[0] : t.length === 2 ? t[0] + " or " + t[1] : t.slice(0, -1).join(", ") + " or " + t[t.length - 1];
  }
  var M = "[\\s(\\[\u2013\u2014,:-]+", Wn = [
    new RegExp("\\b(?:anywhere|any\\s?where|any (?:location|state|city|province|place))(?:\\s+you (?:like|want|choose))?" + M + "(?:in|within|across|inside|throughout)\\s+(?:the\\s+)?(?!world\\b|globe\\b|planet\\b)(.{2,120})", "i"),
    /\b(?:regardless|irrespective)\s+of\s+(?:where\s+you\s+(?:live|are|reside|work)|(?:your\s+)?(?:location|city|state))\s+(?:in|within|across|inside)\s+(?:the\s+)?(.{2,120})/i,
    /\bno\s+(?:location|geographic(?:al)?|geo)\s+(?:restrictions?|requirements?|limits?|limitations?)\s+(?:within|in|inside|across)\s+(?:the\s+)?(.{2,120})/i
  ], Ce = "(?:candidates\\s+|people\\s+|applicants\\s+|employees\\s+|individuals\\s+|talent\\s+|contractors\\s+|freelancers\\s+|workers\\s+|staff\\s+|team members\\s+|full[- ]time employees\\s+)?", qn = [
    /\b(?:must|should|need to|needs to|required to|will need to|have to|has to|are required to|is required to)\s+(?:also\s+|still\s+)?(?:currently\s+)?(?:be\s+)?(?:currently\s+)?(?:physically\s+)?(?:based|located|living|residing|reside|live|resident|domiciled|situated)\s+(?:in|within|inside)\s+(.{2,140})/i,
    /\b(?:must|need to|needs to|have to|has to)\s+(?:also\s+|still\s+)?(?:currently\s+)?be\s+(?:physically\s+)?in\s+(?:the\s+)?(?!a\b|an\b|good|the office)(.{2,120})/i,
    /\b(?:must|should|need to|needs to)\s+(?:be\s+)?(?:able\s+to\s+)?(?:legally\s+)?work\s+(?:from|in|within)\s+(.{2,140})/i,
    /\brequires?\s+(?:you|candidates|applicants|the candidate|employees|team members)\s+to\s+(?:be\s+)?(?:currently\s+)?(?:based|located|living|residing|reside|live|work)\s+(?:in|within|from|inside)\s+(.{2,140})/i,
    /\b(?:as long as|so long as|provided(?: that)?)\s+(?:you(?:'re|’re|\s+are)?|it(?:'s|’s|\s+is)|that(?:'s|’s|\s+is))\s+(?:currently\s+)?(?:(?:based|located|living|residing|reside|live)\s+)?(?:in|within|inside)\s+(?:the\s+)?(.{2,140})/i,
    /\b(?:legally\s+)?(?:authori[sz]ed|eligible|permitted|entitled|allowed|cleared)\s+to\s+(?:legally\s+)?(?:live\s+and\s+)?work\s+(?:for\s+(?:any|an|a\s+\w+)\s+employer\s+)?(?:in|within|for)\s+(?:the\s+)?(?!any\b|the country|the location|this country|which|where)(.{2,140})/i,
    /\bfrom\s+anywhere\s+(?:in|within|across|inside)\s+(?:the\s+)?(?!world\b)(.{2,120})/i,
    /\bwork\s+(?:authori[sz]ation|permit|eligibility|rights?|visa)\s+(?:in|for|within)\s+(?:the\s+)?(?!any\b|the country)(.{2,140})/i,
    /\bright\s+to\s+work\s+in\s+(?:the\s+)?(?!any\b|the country)(.{2,140})/i,
    /\b(?:only|exclusively)\s+(?:open|available|accepting|considering|hiring|recruiting|eligible)\s+(?:to\s+)?(?:applications?\s+|candidates\s+|applicants\s+|residents\s+)?(?:who\s+(?:are|live)\s+)?(?:from|in|within|based\s+in|located\s+in|residing\s+in)\s+(.{2,140})/i,
    /\b(?:open|available)\s+(?:only\s+)?to\s+(?:candidates|applicants|residents|people|those|individuals|talent|professionals)\s+(?:who\s+(?:are|live|reside)\s+)?(?:currently\s+)?(?:based\s+|located\s+|residing\s+|living\s+)?(?:in|within|from)\s+(?!anywhere|any\b)(.{2,140})/i,
    /\b(?:limited|restricted)\s+to\s+(?:candidates\s+|applicants\s+|residents\s+|people\s+)?(?:based\s+|located\s+|living\s+|residing\s+)?(?:(?:in|within|from)\b)?\s*(?:the\s+)?(.{2,120})/i,
    new RegExp("\\b(?:can|able to|are able to|is able to|are only able to|can only|could)\\s+(?:only\\s+|also\\s+|now\\s+|currently\\s+)?(?:hire|employ|consider|accept|recruit|engage|onboard)\\s+" + Ce + "(?:who\\s+(?:are|live|reside)\\s+)?(?:based\\s+|located\\s+|residing\\s+)?(?:in|from|within)\\s*:?\\s+(?!anywhere|any\\b)(.{2,140})", "i"),
    /\b(?:countries|locations|regions|places)\s+(?:where|in which)\s+(?:we|you)\s+(?:can|are able to|may)\s+(?:hire|employ|work|be based|engage)\s*:?\s*(.{2,200})/i,
    /\b(?:this|the)\s+(?:role|position|job|opportunity|opening)\s+(?:is|can be|will be)\s+(?:fully\s+|100%\s+)?(?:remote|performed remotely|done remotely|worked remotely|based)\s+(?:from\s+)?(?:anywhere\s+)?(?:in|within|across|from)\s+(?!the world|anywhere)(?:the\s+)?(.{2,140})/i,
    /\bremote(?:ly)?\s+(?:from\s+)?(?:anywhere\s+)?(?:within|in|across)\s+(?:the\s+)?(?!the world|anywhere|any\b|an?\b|our|this|your|a\s)(.{2,120})/i,
    /\b(?:work|working)\s+remotely\s+from\s+(?!anywhere|home\b|your\b)(?:the\s+)?([A-Z].{1,120})/,
    /\b(?:residents?|citizens?|nationals?)\s+of\s+(?:the\s+)?(.{2,120})/i,
    /\b(?:location|locations|location requirements?|eligible (?:countries|locations|regions)|where)\s*:\s*(.{2,120})/i
  ];
  var jn = [
    /\b(?:we(?:'re| are)?|currently|actively)\s+(?:also\s+)?(?:hiring|recruiting)\s+(?:only\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b)(?:the\s+)?(.{2,120})/i,
    /\b(?:we\s+(?:can|could)\s+)?(?:hire|employ)\s+(?:people\s+|candidates\s+|talent\s+)?in\s+(?:the\s+)?following\s+(?:countries|locations|regions|states)\s*:?\s*(.{2,200})/i,
    /\bopen\s+to\s+(?:candidates|applicants|people|talent)\s+(?:based\s+|located\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b)(?:the\s+)?(.{2,140})/i,
    /\bwe\s+(?:also\s+)?(?:hire|recruit|employ)\s+(?:people\s+|candidates\s+|talent\s+)?(?:in|from|across)\s+(?!anywhere|any\b|all\b|over\b|more\b|most\b)(?:the\s+)?(.{2,120})/i,
    new RegExp("\\b(?:to|we|can)\\s+(?:hire|employ|engage|recruit)\\s+(?:full[- ]time\\s+|part[- ]time\\s+|remote\\s+)?" + Ce + "(?:in|from|across)\\s+(?!anywhere|any\\b|all\\b|over\\b|more\\b|most\\b)(?:the\\s+)?(.{2,120})", "i")
  ];
  var Kn = [
    /\banywhere\s+in\s+the\s+(?:world|globe)\b/i,
    new RegExp("\\b(?:work|working|live|living)\\s+(?:remotely\\s+)?from\\s+anywhere\\b(?!" + M + "(?:in|within|across|inside)\\s+(?!the world))", "i"),
    new RegExp("\\b(?:hire|hiring|recruit|recruiting|employ|employing|welcome|welcoming)\\s+(?:talent\\s+|people\\s+|candidates\\s+|applicants\\s+|team members\\s+)?(?:globally|worldwide|internationally|from anywhere|anywhere|in any country|from any country|in all countries|in most countries|across the (?:globe|world)|all over the world|around the world)\\b(?!" + M + "(?:in|within|across|inside)\\s+(?!the world))", "i"),
    new RegExp("\\b(?:open|available)\\s+to\\s+(?:candidates|applicants|everyone|anyone|people|talent|applications)\\s+(?:from\\s+|in\\s+|located\\s+|based\\s+)?(?:anywhere|worldwide|all over the world|around the world|any country|any location|all countries|every country)\\b(?!" + M + "(?:in|within|across|inside)\\s+(?!the world))", "i"),
    /\b(?:regardless|irrespective)\s+of\s+(?:your\s+|their\s+|the candidate'?s?\s+)?(?:location|country|geography|where you (?:live|are))\b(?!\s+(?:in|within|across|inside)\b)/i,
    /\blocation[- ](?:agnostic|independent)\b/i,
    /\b(?:no|without\s+any|without)\s+(?:location|geographic(?:al)?|country)\s+(?:restrictions?|requirements?|limits?|limitations)\b(?!\s+(?:in|within|across|inside)\b)/i,
    new RegExp("\\b(?:remote|remotely)\\s*[(,:\\-\u2013]\\s*(?:worldwide|global|anywhere)\\b(?!" + M + "(?:in|within|across|inside)\\s+(?!the world))", "i"),
    new RegExp("\\b100%\\s+remote\\s*[(,:\\-\u2013]?\\s*(?:worldwide|global|anywhere)\\b(?!" + M + "(?:in|within|across|inside)\\s+(?!the world))", "i"),
    /\b(?:can|able to)\s+(?:hire|employ|engage)\s+(?:in|from)\s+(?:all|most|many|over \d+|\d+\+?)\s+countries\b/i
  ];
  function xe(e) {
    if (!e) return;
    let [n, t = "", a] = e.split("|"), [i, r] = t.split("!"), c = { how: parseInt(n, 10) || 0, allow: i ? i.split(",") : [] };
    if (n.includes("w") && (c.weak = !0), r && (c.deny = r.split(",")), a) {
      let [d, s, h] = a.split(",");
      Number.isFinite(Number(d)) && Number.isFinite(Number(s)) && (c.tz = [Number(d), Number(s)]), (h === "s" || h === "r") && (c.tzk = h);
    }
    return c;
  }

  // src/core/row.ts
  var cn = ["", "remote", "hybrid", "onsite"], dn = ["intern", "entry", "mid", "senior", "lead", "manager", "director", "exec"], un = ["", "full-time", "part-time", "contract", "internship", "temporary"], mn = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "recruitee", "workday", "site", "remotive", "arbeitnow", "himalayas", "remotejobs", "workingnomads", "jobicy", "remoteok", "fourdayweek"], gn = ["eng", "data", "design", "product", "pm", "marketing", "sales", "cs", "finance", "hr", "ops", "legal", "health", "edu", "hw", "research", "consult", "exec", "other"];
  var pn = ["year", "month", "week", "day", "hour"];
  function Me(e, n) {
    let t = e[9];
    return {
      id: e[0],
      title: e[1],
      company: n.companies[e[2]] || "",
      loc: e[3],
      countries: e[4] ? e[4].split(",") : [],
      cities: e[5] ? e[5].split("|") : [],
      mode: cn[e[6]] || "",
      posted: e[7] * 60,
      seen: e[8] * 60,
      sal: t ? { amin: t[0], amax: t[1], cur: n.currencies[t[2]] || "", per: pn[t[3]] || "year" } : void 0,
      seniority: dn[e[10]] || "mid",
      type: un[e[11]] || "",
      src: mn[e[12]] || "site",
      family: gn[e[13]] || "other",
      skills: e[14] || [],
      req: e[15] || [],
      years: e[16],
      degree: e[17],
      visa: e[18] === 1 ? "yes" : e[18] === 2 ? "no" : "",
      flags: e[19],
      also: e[20],
      areas: e[21] ? e[21].split(",") : ["xx"],
      reach: xe(e[22])
    };
  }

  // src/core/fit.ts
  var De = {
    IN: [5.5, 5.5],
    LK: [5.5, 5.5],
    NP: [5.75, 5.75],
    PK: [5, 5],
    BD: [6, 6],
    AE: [4, 4],
    OM: [4, 4],
    SA: [3, 3],
    QA: [3, 3],
    KW: [3, 3],
    BH: [3, 3],
    SG: [8, 8],
    MY: [8, 8],
    PH: [8, 8],
    CN: [8, 8],
    HK: [8, 8],
    TW: [8, 8],
    ID: [7, 9],
    TH: [7, 7],
    VN: [7, 7],
    JP: [9, 9],
    KR: [9, 9],
    AU: [8, 11],
    NZ: [12, 13],
    GB: [0, 1],
    IE: [0, 1],
    PT: [0, 1],
    ES: [1, 2],
    FR: [1, 2],
    DE: [1, 2],
    NL: [1, 2],
    BE: [1, 2],
    CH: [1, 2],
    AT: [1, 2],
    IT: [1, 2],
    SE: [1, 2],
    NO: [1, 2],
    DK: [1, 2],
    PL: [1, 2],
    CZ: [1, 2],
    FI: [2, 3],
    EE: [2, 3],
    LV: [2, 3],
    LT: [2, 3],
    RO: [2, 3],
    BG: [2, 3],
    GR: [2, 3],
    UA: [2, 3],
    TR: [3, 3],
    IL: [2, 3],
    EG: [2, 3],
    ZA: [2, 2],
    NG: [1, 1],
    KE: [3, 3],
    US: [-8, -4],
    CA: [-8, -3.5],
    MX: [-7, -5],
    BR: [-5, -3],
    AR: [-3, -3],
    CO: [-5, -5],
    CL: [-4, -3],
    PE: [-5, -5]
  }, Pe = [-10, -3], Re = [-1.5, 3];
  function L(e) {
    let n = A(), t = e.map((a) => {
      var i;
      return a === "US" ? "the US" : a === "GB" ? "the UK" : ((i = n.countries.get(a)) == null ? void 0 : i.name) || a;
    });
    return t.length <= 2 ? t.join(" and ") : t.slice(0, 2).join(", ") + " and " + (t.length - 2) + " more";
  }
  function hn(e) {
    return e ? e[0] >= Pe[0] && e[1] <= Pe[1] ? "asks for US working hours" : e[0] >= Re[0] && e[1] <= Re[1] ? "asks for European working hours" : "" : "";
  }
  function Te(e, n, t = !1) {
    return !e || !t && e[1] - e[0] > 6 ? !1 : n.some((a) => {
      let i = De[a];
      return !!i && i[0] <= e[1] + 0.01 && i[1] >= e[0] - 0.01;
    });
  }
  function Ee(e, n) {
    if (!e.tz || !e.tzk) return;
    let t = n.filter((a) => De[a]);
    if (t.length)
      return e.tzk === "s" ? Te(e.tz, t, !0) ? "yes" : "no" : Te(e.tz, t) ? "yes" : void 0;
  }
  function Ie(e) {
    let n = (t) => "UTC" + (t >= 0 ? "+" : "") + (Number.isInteger(t) ? t : t.toFixed(1));
    return e[0] === e[1] ? n(e[0]) : n(e[0]) + " to " + n(e[1]);
  }
  function Ne(e, n) {
    if (!n.length) return { fit: "yes", why: "", basis: "none" };
    let t = e.countries.filter((s) => n.includes(s)), a = L(n.slice(0, 1));
    if (e.mode !== "remote")
      return t.length ? { fit: "yes", why: "In " + L(t), basis: "place" } : e.countries.length ? { fit: "no", why: "In " + L(e.countries), basis: "place" } : { fit: "maybe", why: "Location not listed", basis: "unknown" };
    let i = e.reach || { allow: [], how: 0 }, r = n.filter((s) => !ve(i.deny, s));
    if (!r.length) return { fit: "no", why: "Remote, not open to " + a, basis: i.how === 2 ? "remote-stated" : "remote-read" };
    if (i.tzk === "s" && Ee(i, r) === "no") return { fit: "no", why: "Remote, " + Ie(i.tz) + " only", basis: "remote-hours" };
    if (t.some((s) => r.includes(s)) && !i.allow.length) return { fit: "yes", why: "Remote, open to " + L(t.filter((s) => r.includes(s))), basis: "remote-stated" };
    if (Ae(i.allow, r)) {
      let s = i.weak ? "remote-guess" : i.how === 2 ? "remote-stated" : "remote-read";
      if (i.allow.includes("*")) return i.weak ? { fit: "maybe", why: "Remote, may hire worldwide", basis: s } : { fit: "yes", why: "Remote, open worldwide", basis: s };
      let h = i.allow.filter((w) => r.includes(w));
      return { fit: "yes", why: (i.weak ? "Remote, likely open to " : "Remote, open to ") + (h.length ? L(h) : Q(i.allow.filter((w) => w[0] === "@").slice(0, 1))), basis: s };
    }
    if (i.allow.length) {
      let s = Q(i.allow);
      return i.weak ? { fit: "no", why: "Likely " + s + " only", basis: "remote-guess" } : { fit: "no", why: s + " only", basis: i.how === 2 ? "remote-stated" : "remote-read" };
    }
    let c = Ee(i, r);
    if (c === "yes") return { fit: "yes", why: "Remote, works in your time zone", basis: "remote-hours" };
    if (c === "no") return { fit: "no", why: "Remote, " + Ie(i.tz) + " only", basis: "remote-hours" };
    let d = hn(i.tz);
    return { fit: "maybe", why: d ? "Remote, " + d : "Remote, location not stated", basis: "remote-unclear" };
  }

  // src/core/types.ts
  var P = { none: 0, school: 1, diploma: 2, bachelor: 3, master: 4, doctorate: 5 };

  // src/core/extract.ts
  var Ue, $ = String.raw(Ue || (Ue = V(["(d{1,3}(?:[,.]d{2,3})+|d+(?:.d+)?)s*(k|m|mn|million|l|lakhs?|lacs?|lpa|cr|crores?)?\b"], ["(\\d{1,3}(?:[,.]\\d{2,3})+|\\d+(?:\\.\\d+)?)\\s*(k|m|mn|million|l|lakhs?|lacs?|lpa|cr|crores?)?\\b"]))), Oe, it = new RegExp($ + String.raw(Oe || (Oe = V(["s*(?:-|to|and)s*(?:[^ds]{0,4}s*)?"], ["\\s*(?:-|to|and)\\s*(?:[^\\d\\s]{0,4}\\s*)?"]))) + $, "i"), at = new RegExp($, "i");
  var rt = [
    [P.doctorate, /\b(ph\.?\s?d|doctorate|doctoral degree|d\.?phil)\b/i],
    [P.master, /\b(master'?s|masters|m\.\s?s\.?(?=\s+(?:in|degree))|ms\s+(?:in|degree)|m\.?sc\b|mba\b|m\.?\s?tech\b|m\.e\.|mca\b|pgdm\b|post[- ]?graduate degree|post[- ]?graduation|advanced degree|graduate degree)\b/i],
    [P.bachelor, /\b(bachelor'?s|bachelors|b\.\s?s\.?(?=\s+(?:in|degree))|bs\s+(?:in|degree)|ba\s+(?:in|degree)|b\.\s?a\.?(?=\s+in)|b\.?sc\b|b\.?\s?tech\b|b\.e\.|bca\b|bba\b|b\.?com\b|undergraduate degree|university degree|college degree|4[- ]year degree|four[- ]year degree|degree in\b|graduate in\b|any graduate|graduation)\b/i],
    [P.diploma, /\b(associate'?s? degree|diploma)\b/i],
    [P.school, /\b(high school|hsc\b|12th|10\+2|secondary school|ged\b)\b/i]
  ];
  var fn = /^(i{1,3}|iv|v|[1-5]|l[1-9]|e[1-9]|p[1-9]|ic[1-9]|m[1-9]|t[1-9])$/i, z = /* @__PURE__ */ new Map(), U = /* @__PURE__ */ new Map();
  function W(e) {
    let n = z.get(e);
    return n || (z.size > 4e4 && (z.clear(), U.clear()), n = bn(e), z.set(e, n)), n;
  }
  function bn(e) {
    let n = A(), a = H(e.replace(/\([^)]*\)/g, " ").replace(/\s[-,|/:]\s.*$/, (o) => o.length > 30 ? "" : o)).split(" ").filter(Boolean), i = [];
    for (let o of a) {
      let b = n.abbrev.get(o);
      b ? i.push(...b.split(" ")) : i.push(o);
    }
    let r = i.join(" "), c, d = (o) => {
      let b = ["intern", "entry", "mid", "senior", "lead", "manager", "director", "exec"];
      (!c || b.indexOf(o) > b.indexOf(c)) && (c = o);
    };
    for (let o = 0; o < i.length; o++) {
      let b = i[o] + " " + (i[o + 1] || ""), S = n.seniority.get(b);
      if (S) {
        d(S), o++;
        continue;
      }
      let k = n.seniority.get(i[o]);
      k && (i[o] === "associate" && o > 0 && i[o - 1] !== "senior" || /^(i|1|2|3|4|ii|iii|iv)$/.test(i[o]) && o === 0 || i[o] === "lead" && /^(generation|gen|qualification|nurturing|management|routing|scoring)$/.test(i[o + 1] || "") || d(k));
    }
    /\bhead of\b/.test(r) && d("director"), /\bvice president\b|\bchief\b/.test(r) && d("exec"), (/^(managing )?partner\b/.test(r) || /\b(equity|managing|senior) partner$/.test(r)) && d("exec"), /\bmanager\b/.test(r) && !/\b(account|product|project|program|programme|community|social media|content|marketing|relationship|case|property|office|success|territory|brand|campaign|category|key account|sales)\b.*\bmanager\b/.test(r) && d("manager");
    let s = "other";
    for (let o of n.families) {
      let b = o.tokens.length;
      for (let S = 0; S + b <= i.length; S++) {
        let k = !0;
        for (let l = 0; l < b; l++) i[S + l] !== o.tokens[l] && i[S + l] !== o.tokens[l] + "s" && (k = !1);
        if (k) {
          s = o.family;
          break;
        }
      }
      if (s !== "other") break;
    }
    s === "other" && /\bengineer(ing)?\b/.test(r) && (s = "eng"), s === "other" && /\banalyst\b/.test(r) && (s = "data"), s === "other" && /\bmanager\b/.test(r) && (s = "ops");
    let h = i.slice().reverse().find((o) => n.roles.has(o)), w = new Set(Array.from(n.seniority.keys()).flatMap((o) => o.split(" ")).filter((o) => o !== "lead" && o !== "head")), C = i.filter((o) => !w.has(o) && !fn.test(o) && !/^(of|and|the|for|in|to|a|an|at|with|remote|hybrid|onsite|new|grad|graduate)$/.test(o));
    return { norm: r, core: C, seniority: c, family: s, role: h };
  }
  var X = {
    developer: "engineer",
    programmer: "engineer",
    engineers: "engineer",
    developers: "engineer",
    specialist: "specialist",
    executive: "specialist",
    officer: "specialist",
    associate: "specialist",
    consultant: "consultant",
    advisor: "consultant",
    adviser: "consultant",
    representative: "representative",
    rep: "representative",
    frontend: "frontend",
    front: "frontend",
    backend: "backend",
    back: "backend",
    analytics: "analyst",
    analysis: "analyst",
    analyst: "analyst",
    mgr: "manager",
    management: "manager",
    lead: "lead",
    head: "lead"
  };
  function Le(e) {
    return new Set(e.map((n) => X[n] || n.replace(/s$/, "")));
  }
  function Be(e, n) {
    let t = W(e), a = W(n);
    if (!t.core.length || !a.core.length) return 0;
    let i = U.get(e) || U.set(e, Le(t.core)).get(e), r = U.get(n) || U.set(n, Le(a.core)).get(n), c = 0;
    for (let w of i) r.has(w) && c++;
    let d = c / (i.size + r.size - c), s = t.family !== "other" && t.family === a.family ? 1 : 0, h = t.role && a.role && (X[t.role] || t.role) === (X[a.role] || a.role) ? 1 : 0;
    return Math.min(1, 0.45 * s + 0.4 * d + 0.15 * h + (d === 1 ? 0.15 : 0));
  }

  // src/core/jd.ts
  var pt = new Set("build built building explain explaining run running join drive driving help helping make making create creating ensure work works manage managing lead leading develop developing support supporting provide providing deliver delivering own owning partner partnering collaborate collaborating design write writing bring grow growing learn love hire hiring get take bachelor bachelors degree degrees master masters quantitative field fields related equivalent relevant years year plus equal opportunity employer applicants application apply benefits salary range compensation location office remote hybrid ability able across based day days week weeks month months people person someone something things way ways want wants need needs similar clear messy turn real every weekly daily quickly fast best high quality deep hands end uses answers results result make sure set sets shape shaping keep stay good great excellent strong solid proven worldwide global local team teams role roles company companies candidate candidates opportunity opportunities environment culture mission vision values including include includes within also well using use used various multiple different other others new own".split(/\s+/));

  // src/ats/dates.ts
  var Sn = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|fall|autumn|winter)", j = "(?:19[5-9]\\d|20[0-4]\\d)", kn = "(?:'|\u2019)\\d{2}", K = "(?:" + Sn + "\\.?,?\\s*(?:" + j + "|" + kn + ")|(?:0?[1-9]|1[0-2])\\s*[/.-]\\s*" + j + "|" + j + "\\s*[/.-]\\s*(?:0?[1-9]|1[0-2])(?!\\d)|" + j + ")", An = "(?:present|current(?:ly)?|now|till\\s*date|to\\s*date|today|ongoing|date|continuing)", At = new RegExp("(" + K + ")\\s*(?:-|to|until|till|through|\u2013|\u2014|~)\\s*(" + K + "|" + An + ")", "gi"), vt = new RegExp("(?:since|from)\\s+(" + K + ")", "gi"), Ct = new RegExp("(" + K + ")", "gi");

  // src/ats/lexicon.ts
  var vn = new Set(
    "accelerated achieved acquired adapted added addressed administered advanced advised advocated aligned allocated analyzed analysed anticipated applied appointed architected arranged assembled assessed assigned attained audited authored automated balanced boosted briefed brought budgeted built calculated campaigned captured centralized chaired championed charted clarified closed coached collaborated collected combined commissioned communicated compiled completed composed computed conceived conceptualized condensed conducted consolidated constructed consulted contracted contributed controlled converted convinced coordinated corrected counseled crafted created cultivated curated cut debugged decreased defined delegated delivered demonstrated deployed designed detected determined developed devised diagnosed directed discovered dispatched documented doubled drafted drove earned edited educated elevated eliminated enabled encouraged engaged engineered enhanced ensured established estimated evaluated examined exceeded executed expanded expedited experimented explained explored facilitated finalized fixed forecasted formalized formed formulated fostered founded generated grew guided halved handled headed helped hired identified implemented improved incorporated increased influenced informed initiated innovated inspected inspired installed instituted instructed integrated interpreted interviewed introduced invented investigated launched led leveraged lifted lowered maintained managed mapped marketed maximized measured mediated mentored merged migrated minimized mobilized modeled modelled modernized monitored motivated navigated negotiated nurtured observed obtained onboarded opened operated optimized orchestrated organized originated outperformed overhauled oversaw owned partnered performed persuaded piloted pioneered planned positioned predicted prepared presented prevented prioritized processed procured produced programmed projected promoted proposed prototyped proved provided published purchased qualified quantified raised ranked rebuilt recommended reconciled recorded recruited redesigned reduced refactored refined reformed regulated rehabilitated reinforced released remodeled rendered reorganized repaired replaced reported represented researched resolved restored restructured retained revamped reviewed revised revitalized saved scaled scheduled screened secured segmented selected served set shaped shipped simplified sold solved spearheaded specified standardized steered streamlined strengthened structured succeeded supervised supported surpassed surveyed sustained synthesized systematized tailored targeted taught tested tracked trained transformed translated tripled troubleshot uncovered unified upgraded used utilized validated verified visualized won wrote ran cleaned hosted sourced answered drafted modelled scoped shortlisted pitched closed tuned benchmarked prospected qualified upsold cross-sold localized translated illustrated photographed filmed".split(/\s+/)
  );

  // src/ats/parse.ts
  var xn = [
    ["experience", ["experience", "work experience", "professional experience", "employment history", "employment", "work history", "career history", "relevant experience", "professional background", "experience summary", "internships", "internship", "internship experience", "industrial experience", "positions held", "job history", "professional history", "work experience and internships", "experience and internships", "career", "employment record", "industry experience", "professional experiences", "work experiences"]],
    ["education", ["education", "academic background", "academic qualifications", "educational qualifications", "educational qualification", "qualifications", "academics", "education and training", "education and certifications", "academic details", "scholastic profile", "educational background", "academic profile", "academic qualification", "education details", "academic credentials"]],
    ["skills", ["skills", "technical skills", "key skills", "core skills", "core competencies", "competencies", "areas of expertise", "expertise", "skills and tools", "tools", "technologies", "tech stack", "technical proficiencies", "skill set", "skillset", "it skills", "computer skills", "software skills", "professional skills", "key competencies", "strengths", "toolkit", "tools and technologies", "skills and abilities", "technical expertise", "skills summary", "relevant skills", "skills and competencies", "technical competencies"]],
    ["summary", ["summary", "professional summary", "profile", "professional profile", "career summary", "career objective", "objective", "about me", "about", "executive summary", "personal statement", "overview", "career profile", "introduction", "profile summary", "summary of qualifications", "professional overview", "career overview"]],
    ["projects", ["projects", "academic projects", "personal projects", "key projects", "project experience", "selected projects", "side projects", "portfolio", "project work", "major projects", "notable projects"]],
    ["certifications", ["certifications", "certificates", "licenses", "licenses and certifications", "licences", "certification", "courses", "training", "trainings", "professional development", "courses and certifications", "online courses", "certifications and training", "licenses and certificates", "accreditations"]],
    ["awards", ["awards", "honors", "honours", "achievements", "accomplishments", "awards and achievements", "recognition", "scholarships", "honors and awards", "key achievements"]],
    ["publications", ["publications", "research", "papers", "research experience", "research and publications"]],
    ["languages", ["languages", "language proficiency", "languages known", "language skills"]],
    ["volunteer", ["volunteer", "volunteering", "volunteer experience", "community service", "extracurricular", "extracurricular activities", "extra curricular activities", "leadership and activities", "activities", "positions of responsibility", "leadership", "leadership experience"]],
    ["interests", ["interests", "hobbies", "hobbies and interests", "personal interests"]],
    ["personal", ["personal details", "personal information", "personal data", "declaration", "personal particulars"]],
    ["references", ["references", "referees"]],
    ["contact", ["contact", "contact information", "contact details"]]
  ], Mn = /* @__PURE__ */ new Map();
  for (let [e, n] of xn) for (let t of n) Mn.set(t, e);

  // src/ats/match.ts
  var Pn = { intern: 0, entry: 0, mid: 2, senior: 5, lead: 7, manager: 5, director: 10, exec: 15 };
  function Fe(e, n) {
    var y;
    let t = A(), a = (m) => {
      var v;
      return ((v = t.skills[m]) == null ? void 0 : v.cat) !== "soft";
    }, i = e.req.length ? e.req : e.skills.filter(a).slice(0, 8), r = new Set(i), c = new Set(n.skills), d = i.filter((m) => c.has(m)), s = i.filter((m) => !c.has(m)), h = i.length ? d.length / i.length : 0.5, w = e.skills.filter((m) => !r.has(m) && a(m)).slice(0, 12), C = w.length ? w.filter((m) => c.has(m)).length / w.length : h, o = 0.8 * h + 0.2 * C, b = 0;
    for (let m of n.titles) b = Math.max(b, Be(m, e.title));
    let S = n.families.includes(e.family) ? 1 : 0, k = e.years >= 0, l = k ? e.years : (y = Pn[e.seniority]) != null ? y : -1, u = l <= 0 ? 1 : k ? Math.min(1, n.years / l) : Math.min(1, 0.35 + 0.65 * n.years / l), f = e.degree < 0 ? 1 : n.degree < 0 ? 0.6 : n.degree >= e.degree ? 1 : 0.4, g = 100 * (0.5 * o + 0.25 * Math.max(b, S * 0.6) + 0.17 * u + 0.08 * f), p = "ok";
    return e.seniority === "intern" && n.years >= 1.5 ? (g *= 0.72, p = "over") : e.seniority === "entry" && n.years >= 6 ? (g *= 0.85, p = "over") : l > 0 && n.years < l * 0.6 && (p = "under"), { score: Math.round(g), have: d, missing: s, need: l, needStated: k, title: b, level: p };
  }

  // src/core/reason.ts
  var He = (e, n = 2) => e.slice(0, n).map(N).join(", ") + (e.length > n ? " and " + (e.length - n) + " more" : "");
  function Ge(e) {
    let n = e.have.length + e.missing.length, t = "";
    return n ? e.missing.length ? e.have.length ? t = e.have.length + " of " + n + " key skills on your CV. Missing " + He(e.missing) + "." : t = "None of their key skills are on your CV: " + He(e.missing, 3) + "." : t = n === 1 ? "You have the key skill they ask for." : "You have all " + n + " key skills they ask for." : t = e.title >= 0.6 ? "Your titles match this role." : "This job lists no clear key skills.", e.level === "over" ? t += " Below your experience." : e.level === "under" && e.need > 0 && (t += " Asks " + e.need + "+ years" + (e.needStated ? "" : " for this level") + "."), t;
  }

  // src/mailer/engine.ts
  var Rn = "0.5.0";
  return Ve(Tn);
})();
