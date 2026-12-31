<script lang="ts">
	import { onMount, tick } from "svelte";
	import { dev } from "$app/environment";
	import {
		Button,
		ComboBox,
		ContentDialog,
		Flyout,
		IconButton,
		MenuFlyout,
		MenuFlyoutDivider,
		MenuFlyoutItem,
		SegmentedControlButton,
		Slider,
		TextArea,
		TextBlock,
		TextBox,
		ToggleSwitch
	} from "fluent-svelte-extra";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import { unclip } from "$lib/services/unclip";

	import { getVersion } from "@tauri-apps/api/app";
	import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
	import { openPath } from "@tauri-apps/plugin-opener";

	import AdvancedSections from "$lib/components/settings/AdvancedSections.svelte";
	import AboutDialog from "$lib/components/dialogs/AboutDialog.svelte";
	import AppSettings from "$lib/components/settings/AppSettings.svelte";
	import LoginDialog from "$lib/components/dialogs/LoginDialog.svelte";
	import UpdateDialog from "$lib/components/dialogs/UpdateDialog.svelte";
	import { checkForUpdate, type UpdateCheck } from "$lib/services/updater";
	import ColorField from "$lib/components/ui/ColorField.svelte";
	import ColorPicker from "$lib/components/ui/ColorPicker.svelte";
	import CssEditor from "$lib/components/ui/CssEditor.svelte";
	import Icon from "$lib/components/ui/Icon.svelte";
	import StatusBar from "$lib/components/ui/StatusBar.svelte";
	import { isEnter } from "$lib/services/events";
	import GithubImportDialog from "$lib/components/dialogs/GithubImportDialog.svelte";
	import ThemeExportDialog from "$lib/components/dialogs/ThemeExportDialog.svelte";
	import ThemeImportDialog from "$lib/components/dialogs/ThemeImportDialog.svelte";
	import ThemeAuditDialog from "$lib/components/dialogs/ThemeAuditDialog.svelte";
	import Launcher from "$lib/components/layout/Launcher.svelte";
	import NavRail from "$lib/components/layout/NavRail.svelte";
	import Section from "$lib/components/ui/Section.svelte";
	import SegmentedControl from "$lib/components/ui/Segmented.svelte";
	import TitleBar from "$lib/components/layout/TitleBar.svelte";
	import { setPresenceEnabled, updatePresence } from "$lib/services/discord";
	import { installEasterEgg } from "$lib/services/easterEgg";
	import { applyNewYearTheme } from "$lib/services/newYear";
	import Snowfall from "$lib/components/layout/Snowfall.svelte";
	import {
		SNOW_MAX_FLAKES,
		SnowWeatherPoller,
		WINTER_SEASON_CHECK_MS,
		initialSnowWeatherState,
		isWinterSeason,
		type SnowLocation,
		type SnowWeatherState
	} from "$lib/services/weather";
	import type { NavId } from "$lib/services/nav";
	import {
		DEFAULT_SETTINGS,
		applyAppTheme,
		clampPanelWidth,
		loadSettings,
		saveSettings,
		type AppSettings as AppSettingsState
	} from "$lib/services/settings";
	import {
		deleteProject,
		importCssText,
		formatUpdated,
		isUiState,
		listProjects,
		loadProject,
		renameProject,
		saveProject,
		setPreviewVisible,
		type EditorUiState,
		type Project,
		type ProjectSummary
	} from "$lib/services/projects";
	import { invoke } from "@tauri-apps/api/core";
	import {
		defaultAdv,
		buildAdvImports,
		buildAdvRules,
		buildAdvTokens,
		controlledRuleProps,
		ADV_TOKEN_KEYS,
		type AdvState
	} from "$lib/theme/advancedBuild";
	import { extractUrl, mergeRuleOverrides, resolveLength } from "$lib/theme/cssDecls";
	import { FDS_TOKENS } from "$lib/theme/catalog.generated";
	import { SITE_DEFAULTS, catalogDefault, seedColor, seedColors } from "$lib/theme/defaults";
	import { HistoryManager } from "$lib/history/editorHistory";
	import { isEditableShortcutTarget, matchEditorShortcut } from "$lib/history/shortcuts";
	import type { ThemePackage } from "$lib/theme/themePackage";
	import type { TokenMap } from "$lib/theme/themeAudit";
	import {
		LIVE_TOKEN_NAMES,
		fetchLiveThemeSnapshot,
		isDocAccentSiteDefault,
		normalizeLiveThemeSnapshot,
		reconcileDocWithLive,
		type LiveThemeData
	} from "$lib/theme/liveTheme";
	import { STARTER_MARKER, starterTemplate } from "$lib/theme/starter";
	import {
		LIQUID_GLASS_TARGET_GROUPS,
		buildLiquidGlassScript,
		liquidGlassRuleSelector
	} from "$lib/theme/liquidGlass";
	import {
		DEFAULT_ACCENT,
		accountLogout,
		applyCssText,
		applyLiquidGlassScript,
		applyTheme,
		debounce,
		defaultDoc,
		fetchAccountInfo,
		previewClearData,
		previewLoginState,
		previewNavigate,
		previewReload,
		readCssFile,
		readImageDataUri,
		setPreviewBounds,
		writeCssFile,
		PRESETS,
		type AccountInfo,
		type ThemeDoc
	} from "$lib/theme/theme";
	import { PARAM_ROUTES, ROUTES, SITE_ORIGIN, VIEWPORTS } from "$lib/services/routes";
	import {
		BADGE_SELECTOR,
		BADGE_TEXT_SELECTOR,
		BG_BODY_SELECTOR,
		BG_TRANSPARENT_SELECTOR,
		CARD_SELECTOR,
		ENHANCED_SELECTOR,
		ENHANCED_TEXT_SELECTOR,
		AVATAR_SELECTOR,
		BANNER_PROGRESS_SELECTOR,
		BANNER_SELECTED_SELECTOR,
		COMMENT_INPUT_SELECTOR,
		COMMENT_SELECTOR,
		FONT_PRESETS,
		KNOWN_SELECTORS,
		TEXT_TOKENS,
		LOGO_IMAGE_HIDE_SELECTOR,
		LOGO_IMAGE_SELECTOR,
		LOGO_BADGE_SELECTOR,
		LOGO_ROW_SELECTOR,
		LOGO_TEXT_SELECTOR,
		MASCOT_SLOTS,
		PLAYER_BAR_SELECTOR,
		PLAYER_EPISODE_SELECTOR,
		PLAYER_SLIDER_SELECTOR,
		RELEASED_BADGE_SELECTOR,
		RELEASED_TEXT_SELECTOR,
		SCROLLBAR_SELECTOR,
		SIDEBAR_SELECTOR
	} from "$lib/theme/advanced";
	import {
		BUTTON_TEXT_SELECTOR,
		BUTTON_TOKENS,
		DEFAULT_ACCENT_RAMP,
		DURATION_TOKENS,
		EASINGS,
		EASING_TOKEN,
		HOVER_TOKENS,
		LINK_TOKENS,
		SIDEBAR_SELECTED_TOKEN,
		SURFACE_TOKENS,
		SYSTEM_TOKENS,
		fromCssColor,
		hexToRgb,
		hslToRgb,
		toCssColor
	} from "$lib/theme/customization";

	const RAMP_NAMES = [
		"accent-light-3",
		"accent-light-2",
		"accent-light-1",
		"accent-base",
		"accent-dark-1",
		"accent-dark-2",
		"accent-dark-3"
	];

	// Kontrollerin üretebileceği HER token/kural anahtarı — bir bölüm
	// kapatıldığında `doc.tokenOverrides`/`doc.ruleOverrides`'tan bunlar
	// silinip ÖYLE yeniden birleştiriliyor (bkz. aşağıdaki reaktif blok).
	// `KNOWN_SELECTORS` zaten bu amaçla bakımı yapılan tam liste (advanced.ts);
	// burada yalnız temel (Gelişmiş dışı) buton metni selector'ı ekleniyor.
	const TOKEN_KEY_UNIVERSE = [...ADV_TOKEN_KEYS, ...HOVER_TOKENS, ...BUTTON_TOKENS]
		.map((t) => (typeof t === "string" ? t : t.token))
		.concat(DURATION_TOKENS.map((t) => t.token), EASING_TOKEN);
	const RULE_KEY_UNIVERSE = [...KNOWN_SELECTORS, BUTTON_TEXT_SELECTOR];

	// Kontrollerin bir kuralda SAHİP OLDUĞU özellikler.
	//
	// `TOKEN_KEY_UNIVERSE` zaten özellik düzeyinde çalışıyor (bir token = bir
	// bildirim), ama kurallar öyle değil: tek bir selector'ın gövdesinde hem
	// kontrollerin ürettiği hem de kullanıcının dosyasından gelen bildirimler
	// yan yana durabiliyor. Aşağıdaki harita, yeniden birleştirmede hangi
	// bildirimlere dokunulacağını söylüyor; gerisi olduğu gibi korunuyor
	// (bkz. `cssDecls.ts` -> `mergeRuleOverrides`).
	//
	// `BUTTON_TEXT_SELECTOR` gelişmiş bölümlerin değil `buildRules`'ın çıktısı,
	// bu yüzden elle katılıyor.
	const CONTROLLED_RULE_PROPS: Record<string, Set<string>> = {
		...controlledRuleProps(),
		[BUTTON_TEXT_SELECTOR]: new Set(["color"])
	};

	// --- Tek state -----------------------------------------------------------
	// Görsel kontroller ve kod editörü aynı `doc` üzerinde çalışır:
	//   görsel değişiklik -> apply_theme    -> css -> editöre yazılır
	//   kod değişikliği   -> apply_css_text -> doc -> kontrollere yazılır
	// Yeni bölümlerin hepsi `tokenOverrides` / `ruleOverrides` haritalarından
	// geçtiği için bu senkron onlar için de kendiliğinden çalışıyor.
	let doc: ThemeDoc = defaultDoc();
	let cssText = "";
	let ramp: string[] = [];
	let error = "";
	let copied = false;
	let lastPushed = "";

	// Liquid Glass: önizlemeye uygulanan son betik ve bekleyen debounce.
	let lastGlassScript = "";
	let glassScriptTimer: ReturnType<typeof setTimeout> | null = null;
	let glassScriptCopied = false;
	let glassScriptStatus = "";
	let glassCopyTimer: ReturnType<typeof setTimeout> | null = null;

	/**
	 * Editör panelinin sekmesi.
	 *
	 * Arayüzde sade adlarla görünür (Hızlı / Gelişmiş / CSS), kayıtlı projeler
	 * ve mevcut kod yolları bozulmasın diye iç değerler `basic/all/code` kalır.
	 *
	 *   Hızlı    — en çok istenen beş ayar; teknik bilgisi olmayan biri buraya
	 *              girip işini bitirebilmeli.
	 *   Gelişmiş — bütün bölümler, gruplandırılmış + aranabilir tek akış.
	 *   CSS      — kod editörü.
	 */
	let editorTab: "basic" | "all" | "code" = "basic";

	/**
	 * `editMode` artık türetilmiş: davranışı (kod modunda kullanıcının metnini
	 * ezmemek, Discord durumunu yazmak) hâlâ bu ikili ayrım belirliyor, ama
	 * arayüzün tek doğru kaynağı `editorTab`.
	 */
	let editMode: "visual" | "code" = "visual";
	$: editMode = editorTab === "code" ? "code" : "visual";

	/** Kaydedilmiş bir kip değerinden sekmeye. */
	const tabFromMode = (mode: "visual" | "code") => (mode === "code" ? "code" : "basic");

	/**
	 * "Hızlı" sekmesinde görünen bölümler.
	 *
	 * Beşi de "temayı açan biri ilk olarak neyi değiştirmek ister" sorusunun
	 * karşılığı: rengi, arka planı, logoyu, köşeleri, yazı tipini. Liste burada
	 * duruyor çünkü hem bu dosyanın kendi bölümlerini (vurgu, köşe) hem de
	 * `AdvancedSections`'ınkileri (arka plan, logo, yazı tipi) kapsıyor.
	 */
	const BASIC_SECTIONS = ["accent", "glass", "bg", "logo", "radius", "typo"];

	/** Gelişmiş sekmesindeki arama için bölüm başlıkları + eş anlamlılar. */
	const SECTION_SEARCH_TERMS: Record<string, string> = {
		accent: "vurgu renk accent palet renk tonu doygunluk ışıklılık",
		glass: "liquid glass cam glassmorphism kırılma refraction blur saydamlık efekt",
		text: "yazı metin renkleri odak focus",
		surface: "sayfa arka planı yüzey zemin katman yüzeyler",
		typo: "yazı tipi font tipografi boyut",
		bg: "arka plan görseli wallpaper resim",
		logo: "logo site adı marka başlık",
		mascot: "setsuki maskot karakter",
		avatar: "profil fotoğrafı avatar",
		cards: "kartlar kart gölge parıltı köşe",
		banner: "ana sayfa üst bölümü banner slider ilerleme",
		sidebar: "kenar çubuğu menü sidebar gezinme",
		player: "video oynatıcı player altyazı kontrol",
		comments: "yorumlar yorum",
		badges: "rozetler rozet badge next-gen",
		scrollbar: "kaydırma çubuğu scrollbar",
		radius: "köşe yumuşaklığı yuvarlaklık radius",
		motion: "hareket geçişler animasyon süre easing",
		buttons: "düğme buton renkleri",
		hover: "fare üzerindeyken hover etkileşim",
		links: "bağlantılar link hyperlink",
		system: "uyarı ve bildirim sistem durum renkleri",
		raw: "ham css kod"
	};
	const ALL_SECTION_KEYS = Object.keys(SECTION_SEARCH_TERMS);

	let sectionQuery = "";

	function matchesSectionQuery(section: string): boolean {
		const query = sectionQuery.trim().toLocaleLowerCase("tr");
		if (!query) return true;
		const terms = `${section} ${SECTION_SEARCH_TERMS[section] ?? ""}`.toLocaleLowerCase("tr");
		return terms.includes(query);
	}

	$: showSection = (section: string) =>
		editorTab === "all"
			? matchesSectionQuery(section)
			: editorTab === "basic" && BASIC_SECTIONS.includes(section);

	$: hasVisibleSection = ALL_SECTION_KEYS.some((key) => showSection(key));


	// --- Üst düzey görünüm ---------------------------------------------------
	// Uygulama artık doğrudan editöre düşmüyor: açılışta ana ekran gelir.
	// SvelteKit route'u değil basit bir durum makinesi kullanmamızın gerekçesi
	// `$lib/services/nav.ts`'te.
	let view: NavId = "home";

	/**
	 * Ayarlar diskten BİLDİRİMDE okunuyor, `onMount`'ta değil.
	 *
	 * Aşağıdaki "her değişimde kaydet" reaktif ifadesi bileşen ilklenirken de
	 * bir kez çalışıyor ve bu, `onMount` geri çağrılarından önce oluyor.
	 * Yükleme `onMount`'ta yapılsaydı sıra şöyle işlerdi: varsayılanlarla
	 * başla -> varsayılanları `localStorage`'a YAZ -> sonra oku. Yani her
	 * açılış kullanıcının kayıtlı ayarlarını siler ve geri varsayılanları
	 * okurdu; ayarlar hiçbir zaman kalıcı olmazdı.
	 *
	 * `ssr = false` (bkz. `+layout.ts`) olduğu için `localStorage` bu noktada
	 * her zaman var; sunucuda çalışan bir kod yolu yok.
	 */
	let settings: AppSettingsState = loadSettings();

	// --- Canlı kar -----------------------------------------------------------
	let winterSeason = isWinterSeason();
	let newYearThemeActive = false;
	let snowWeather: SnowWeatherState = initialSnowWeatherState(
		winterSeason ? settings.snowLocation : null
	);
	let snowPoller: SnowWeatherPoller | null = null;
	let devSnowManual = false;
	let devSnowIntensity = 1;

	$: snowFeatureActive = winterSeason && newYearThemeActive;
	$: activeSnowLocation = snowFeatureActive ? settings.snowLocation : null;
	$: if (snowPoller) snowPoller.setLocation(activeSnowLocation);
	$: snowAmbient = devSnowManual ? false : settings.snowLocation === null;
	$: snowIntensity = devSnowManual ? devSnowIntensity : (snowWeather.intensity ?? 0);

	function handleSnowLocationChange(location: SnowLocation | null) {
		settings = { ...settings, snowLocation: location };
	}

	// Sol panelin genişliği — ayraçtan sürüklenip `settings.panelWidth`e
	// yazılıyor. Önizleme webview'i BAŞKA bir mekanizmadan (previewSlot'u
	// izleyen ResizeObserver -> syncBounds) kendiliğinden yeniden konumlanıyor;
	// burada webview'e dair hiçbir şey yapmıyoruz.
	let panelWidth = clampPanelWidth(settings.panelWidth);
	let panelResizing = false;

	function startPanelResize(e: PointerEvent) {
		e.preventDefault();
		panelResizing = true;
		const startX = e.clientX;
		const startWidth = panelWidth;

		function onMove(ev: PointerEvent) {
			panelWidth = clampPanelWidth(startWidth + (ev.clientX - startX));
		}
		function onUp() {
			panelResizing = false;
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			settings = { ...settings, panelWidth };
		}
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	function resetPanelWidth() {
		panelWidth = DEFAULT_SETTINGS.panelWidth;
		settings = { ...settings, panelWidth };
	}

	let appVersion = "";
	let projects: ProjectSummary[] = [];
	let projectsPath = "";

	// --- Açık proje ----------------------------------------------------------
	// `projectId` boşsa henüz kaydedilmemiş bir çalışma var demektir.
	let projectId = "";
	let projectName = "Yeni tema";
	let projectSource: string | null = null;
	/** Ana ekrandaki kart için kapak görseli — yalnızca ana ekranın "⋮" menüsünden değişir. */
	let coverImage: string | null = null;

	// --- Editör başlığı: proje adı yerinde düzenleme ------------------------
	let editingTitle = false;
	let titleDraft = "";
	let titleInput: HTMLInputElement | null = null;

	async function startTitleEdit() {
		titleDraft = projectName;
		editingTitle = true;
		await tick();
		titleInput?.focus();
		titleInput?.select();
	}

	function cancelTitleEdit() {
		editingTitle = false;
		titleDraft = projectName;
	}

	async function commitTitleEdit() {
		if (!editingTitle) return;
		const next = titleDraft.trim();
		editingTitle = false;
		if (!next || next === projectName) {
			titleDraft = projectName;
			return;
		}
		projectName = next;
		// Kayıtlı bir projede ad değişikliği hemen diske de yansısın. Yeni
		// projede ilk kayıt zaten adı soracağı için burada sadece başlık kalır.
		if (projectId) await persistProject();
	}

	function onTitleKeydown(event: KeyboardEvent) {
		if (isEnter(event)) {
			event.preventDefault();
			(titleInput as HTMLElement | null)?.blur();
		} else if (event.key === "Escape") {
			event.preventDefault();
			cancelTitleEdit();
		}
	}
	/**
	 * Editör'de o an gösterilecek bir tema var mı.
	 *
	 * `navigate()`'in "Editör'e açık tema olmadan girildi" dalını (Ayarlar'daki
	 * hızlı başlama seçicisi buradan tetikleniyor) tetikler mi diye bakıyor.
	 * Ana ekrana dönüldüğünde AŞAĞIDA `false`'a çekiliyor — aksi hâlde bir kez
	 * proje açıldıktan sonra bu bayrak oturum boyunca `true` kalır ve Editör'e
	 * her tıklama sessizce o projeyi geri açar; hızlı başlama ayarını
	 * DEĞİŞTİRSENİZ BİLE hiç devreye girmez, çünkü kapı zaten `!hasOpenProject`
	 * şartında kapalı kalır.
	 */
	let hasOpenProject = false;

	// Ana ekran = "açık tema yok" ekranı. Oraya her dönüşte bayrağı indiriyoruz
	// ki Editör'e bir sonraki giriş `settings.editorQuickStart` /
	// `settings.editorStartupAction`'ı YENİDEN değerlendirsin. `view`'ın hangi
	// yoldan "home" olduğu önemsiz (doğrudan `navigate`, kaydetmeden çık,
	// kaydedip çık) — hepsi buradan geçiyor.
	$: if (view === "home") hasOpenProject = false;
	/**
	 * En son DİSKE yazılan hâlin imzası. `projectSignature` ile karşılaştırarak
	 * kaydedilmemiş değişiklik olup olmadığını anlıyoruz — ayrı bir "dirty"
	 * bayrağı tutmaktansa böylesi güvenilir, çünkü geri alınan bir değişiklik
	 * projeyi otomatik olarak yeniden "temiz" yapıyor.
	 */
	let savedSnapshot = "";
	let projectStatus = "";

	// --- Geri al / yinele -----------------------------------------------------
	//
	// Geçmiş, `projectSignature`ın kapsadığı içerikten (doc + ui + cssText +
	// externalPath) anlık görüntü tutar. `savedSnapshot` ile "diske kaydedildi"
	// takibi aynen korunuyor; `HistoryManager` yalnızca undo/redo zaman
	// çizelgesini yönetiyor. Proje yükleme ve geri alma sırasında
	// `historySuppressed` yeni kayıt açılmasını engelliyor.
	interface EditorSnapshot {
		doc: ThemeDoc;
		ui: EditorUiState;
		cssText: string;
		externalPath: string | null;
		externalDirty: boolean;
	}
	let history: HistoryManager<EditorSnapshot> | null = null;
	let historyReady = false;
	let historySuppressed = false;
	let historyBusy = false;
	let historySignature = "";
	/** Bir sonraki kayda zorla yazılacak ad (ör. "Tümünü sıfırla"). */
	let pendingHistoryLabel: string | null = null;
	let historyState: {
		canUndo: boolean;
		canRedo: boolean;
		undoLabel: string | null;
		redoLabel: string | null;
	} = { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null };

	// Açık projenin zaman damgaları; paket dışa aktarımında başlık bilgisini
	// korumak için kullanılıyor. Kaydedilmemiş yeni projede 0 kalır.
	let projectCreatedAt = 0;
	let projectUpdatedAt = 0;

	// --- Bölüm durumları -----------------------------------------------------
	// Sayısal varsayılanlar `SITE_DEFAULTS`'tan; hepsi sitenin canlı CSS'inden
	// ölçüldü (bkz. defaults.ts). Buraya elle sayı yazmayın.
	let radiusEnabled = false;
	let controlRadius = SITE_DEFAULTS.controlRadius;
	let overlayRadius = SITE_DEFAULTS.overlayRadius;

	let hoverEnabled = false;
	let hoverColors = HOVER_TOKENS.map((s) => ({ hex: "#ffffff", alpha: s.defaultAlpha }));

	let buttonsEnabled = false;
	let buttonColors = BUTTON_TOKENS.map((s) => ({ hex: "#ffffff", alpha: s.defaultAlpha }));
	let buttonTextHex = "#ffffff";

	// --- Varsayılanlar sitenin kendi değerlerinden gelir ----------------------
	// Kontrolleri beyazla başlatmak yanıltıcıydı: kullanıcı henüz hiçbir şey
	// değiştirmemişken sanki her şey beyaza ayarlıymış gibi görünüyordu.
	// Tohumlama artık `defaults.ts` üzerinden katalogdaki gerçek --fds-*
	// varsayılanlarını okuyor ve gelişmiş bölümlerle aynı yolu paylaşıyor.

	// Tohumlama modu bilerek `doc.mode`'dan ayrı tutuluyor. Doğrudan `doc`'u
	// okusaydık şöyle bir döngü oluşurdu:
	//   hoverColors -> doc -> tokenMap -> hoverColors
	// Bu değişken mod butonlarından ve adoptDoc'tan elle güncelleniyor.
	let seedMode = "dark";

	// --- Canlı site token'ları -----------------------------------------------
	// Renk varsayılanları katalogdaki derleme anı değerleri DEĞİL, önizlemede
	// açık olan openani.me'nin o anki computed token'larıdır (bkz. liveTheme.ts).
	// Yılbaşı gibi dönemsel kurallar böylece panele kendiliğinden yansır.
	let liveSite: LiveThemeData | null = null;
	let liveTokens: Record<string, string> | undefined = undefined;
	let liveSiteSignature = "";
	let liveFetching = false;
	let livePollTimer: ReturnType<typeof setInterval> | null = null;

	$: liveTokens = liveSite?.tokens;

	// Bölüm KAPALIYKEN varsayılanları tazele. Açıkken dokunmuyoruz, yoksa
	// kullanıcının girdiği değerler mod değişiminde silinirdi.
	$: if (!hoverEnabled) hoverColors = seedColors(HOVER_TOKENS, seedMode, ramp, liveTokens);
	$: if (!buttonsEnabled) buttonColors = seedColors(BUTTON_TOKENS, seedMode, ramp, liveTokens);
	$: if (!buttonsEnabled) {
		buttonTextHex = seedColor("--fds-text-primary", seedMode, ramp, 100, liveTokens).hex;
	}

	function setMode(mode: "system" | "light" | "dark") {
		doc.mode = mode;
		// Mod değişimi site kök sınıfını da değiştirir; computed token'lar yeni
		// kipten okunsun diye kısa bir gecikmeyle anlık görüntüyü tazele.
		setTimeout(refreshLiveTheme, 100);
	}

	let motionEnabled = false;
	let motionScale = SITE_DEFAULTS.motionScale;
	let motionEasing = EASINGS[0].value;

	// Gelişmiş bölümler. Logo dahil hepsi buradan geçiyor;
	// çıktıları aşağıda mevcut haritalara katılıyor.
	let adv: AdvState = defaultAdv(seedMode, ramp, liveTokens);

	/**
	 * Sıfırlamanın TABANI: düzenlenen şeyin "orijinali".
	 *
	 * Kural iki durumlu:
	 *   * Yeni tema oluşturuluyorsa taban SİTENİN kendi değerleri.
	 *   * Bir `.css` dosyası ya da GitHub içeriği açıldıysa taban O TEMANIN
	 *     içe aktarma anındaki değerleri.
	 *
	 * `null` iken taban site varsayılanı; içe aktarma sonrası bir anlık görüntü
	 * konuyor. Eskiden böyle bir kavram yoktu: kapalı bölümler ve sıfırlama
	 * düğmesi HER ZAMAN site varsayılanına dönüyordu, yani içe aktarılmış bir
	 * temada bir bölümü kapatıp açmak temanın değerlerini siliyordu. Kullanıcı
	 * yalnızca aç-kapa yapıyor, logosunun yazı tipi ve rengi gidiyordu.
	 */
	let advBaseline: AdvState | null = null;

	$: advBaselineOrSite = advBaseline ?? defaultAdv(seedMode, ramp, liveTokens);

	/**
	 * Preview'deki sitenin güncel token anlık görüntüsünü alır ve dokümana işler.
	 *
	 * Sessiz hata: önizleme henüz yüklenmediyse ya da sayfa geçişi sürüyorsa
	 * çağrı başarısız olabilir; kullanıcıya hata basmak yerine bir sonraki
	 * yoklama turu yeniden denenir.
	 */
	async function refreshLiveTheme() {
		if (liveFetching) return;
		liveFetching = true;
		try {
			const raw = await fetchLiveThemeSnapshot(LIVE_TOKEN_NAMES);
			if (!raw?.ready) return;
			const live = normalizeLiveThemeSnapshot(raw);
			if (Object.keys(live.tokens).length === 0) return;
			const signature = JSON.stringify({
				tokens: live.tokens,
				ramp: live.ramp,
				accent: live.accent,
				newYear: live.newYear,
				mode: live.mode
			});
			if (signature === liveSiteSignature) return;
			liveSiteSignature = signature;
			liveSite = live;

			const result = reconcileDocWithLive(doc, live);
			if (result.doc !== doc) doc = result.doc;
			if (result.wasSiteDefault) {
				if (result.accentChanged) {
					accentH = result.doc.accent[0];
					accentS = result.doc.accent[1];
					accentL = result.doc.accent[2];
				}
				if (live.ramp.length === 7) ramp = [...live.ramp];
			}
		} catch {
			// Önizleme hazır değil; sonraki tur dener.
		} finally {
			liveFetching = false;
		}
	}

	/** İçe aktarma sonrası tabanı, o anki kontrol durumundan sabitler. */
	function captureBaseline() {
		advBaseline = structuredClone(adv);
	}

	/** Yeni temaya dönüldüğünde taban yeniden sitenin kendi değerleri olur. */
	function clearBaseline() {
		advBaseline = null;
	}

	$: doc.controlCornerRadius = radiusEnabled ? controlRadius : null;
	$: doc.overlayCornerRadius = radiusEnabled ? overlayRadius : null;

	/** Bölüm durumlarını token haritasına çevirir. */
	function buildTokens(
		hoverOn: boolean,
		hoverList: { hex: string; alpha: number }[],
		buttonsOn: boolean,
		buttonList: { hex: string; alpha: number }[],
		motionOn: boolean,
		scale: number,
		easing: string
	): Record<string, string> {
		const map: Record<string, string> = {};

		if (hoverOn) {
			HOVER_TOKENS.forEach((spec, i) => {
				const css = toCssColor(hoverList[i].hex, spec.alpha ? hoverList[i].alpha : 100);
				if (css) map[spec.token] = css;
			});
		}

		if (buttonsOn) {
			BUTTON_TOKENS.forEach((spec, i) => {
				const css = toCssColor(buttonList[i].hex, spec.alpha ? buttonList[i].alpha : 100);
				if (css) map[spec.token] = css;
			});
		}

		if (motionOn) {
			// Sitenin kendi süre token'larını ölçekliyoruz — yeni bir animasyon
			// sistemi kurmuyoruz. 0 = anlık, 1 = varsayılan, 2 = iki kat yavaş.
			for (const { token, base } of DURATION_TOKENS) {
				map[token] = `${Math.round(base * scale)}ms`;
			}
			map[EASING_TOKEN] = easing;
		}

		return map;
	}

	/** Token karşılığı olmayan ayarları kural haritasına çevirir. */
	function buildRules(buttonsOn: boolean, textHex: string): Record<string, string> {
		const map: Record<string, string> = {};

		if (buttonsOn) {
			const css = toCssColor(textHex, 100);
			if (css) map[BUTTON_TEXT_SELECTOR] = `color: ${css};`;
		}

		return map;
	}

	$: tokenMap = {
		...buildTokens(
			hoverEnabled,
			hoverColors,
			buttonsEnabled,
			buttonColors,
			motionEnabled,
			motionScale,
			motionEasing
		),
		...buildAdvTokens(adv)
	};
	// Gelişmiş bölümlerin çıktısı mevcut haritalara katılıyor. Ayrı bir yol
	// açmıyoruz; böylece kod editörü ve harici dosya senkronu değişmeden çalışıyor.
	$: ruleMap = { ...buildRules(buttonsEnabled, buttonTextHex), ...buildAdvRules(adv) };
	$: importList = buildAdvImports(adv);

	$: if (JSON.stringify(importList) !== JSON.stringify(doc.imports)) {
		doc.imports = importList;
	}

	// Kontrollerden en son üretilen haritalar. Karşılaştırmayı `doc` yerine
	// bunlara yapıyoruz ki kod editöründen benimsenen bir değer, kontrollerin
	// yeniden üretimiyle ezilmesin.
	let lastTokenMap = "{}";
	let lastRuleMap = "{}";
	// adoptDoc çalıştığında bir sonraki yeniden üretim "kullanıcı düzenlemesi"
	// sayılmamalı; yalnızca temel alınır.
	let adopting = false;

	$: {
		const nextTokens = JSON.stringify(tokenMap);
		const nextRules = JSON.stringify(ruleMap);

		if (adopting) {
			// Kod editöründen gelen değerleri baz al, doc'a geri yazma.
			// Kontrole çözülemeyen değerler (ör. elle yazılmış hsla) böylece
			// olduğu gibi korunuyor.
			lastTokenMap = nextTokens;
			lastRuleMap = nextRules;
			adopting = false;
		} else {
			// Basit spread ({...eski, ...yeni}) eksik bir anahtarı SİLMEZ; bir
			// bölüm kapatılınca o anahtar `tokenMap`/`ruleMap`'ten kaybolur ama
			// spread eski değeri kalıcı bırakırdı ("kapat" hiçbir şey yapmamış
			// gibi görünürdü). Bu yüzden önce kontrollü anahtarların TAMAMI
			// siliniyor, sonra güncel harita üstüne yazılıyor — kapalı bir
			// bölümün anahtarı yeniden eklenmez, açık olanınki eklenir.
			if (nextTokens !== lastTokenMap) {
				lastTokenMap = nextTokens;
				const cleaned = { ...doc.tokenOverrides };
				for (const key of TOKEN_KEY_UNIVERSE) delete cleaned[key];
				doc.tokenOverrides = { ...cleaned, ...tokenMap };
			}
			// Kurallarda anahtarı komple silip yenisini yazmak DEĞİL, bildirim
			// bildirim birleştirme yapılıyor. Sebebi: bir selector'ın gövdesi
			// yalnızca kontrollerin ürettiklerinden ibaret olmayabilir. Harici
			// bir tema `.slider.orientation-horizontal`a `color`, `position`,
			// `block-size` gibi kontrollerde karşılığı olmayan bildirimler
			// yazıyor; gövdeyi komple değiştiren eski yol, kullanıcı hiçbir
			// şeye dokunmasa bile ilk yeniden üretimde onları siliyordu.
			if (nextRules !== lastRuleMap) {
				lastRuleMap = nextRules;
				doc.ruleOverrides = mergeRuleOverrides(
					doc.ruleOverrides,
					ruleMap,
					RULE_KEY_UNIVERSE,
					CONTROLLED_RULE_PROPS
				);
			}
		}
	}

	/**
	 * `forceText`: kod modunda normalde kullanıcının metnini EZMİYORUZ, ama
	 * sıfırlama tam olarak bunu yapmak zorunda — yoksa kontroller sıfırlanır,
	 * editördeki metin eski hâlinde kalır ve iki mod birbirinden ayrışır.
	 */
	async function applyGlassScriptNow(script: string): Promise<boolean> {
		if (glassScriptTimer) {
			clearTimeout(glassScriptTimer);
			glassScriptTimer = null;
		}
		const previous = lastGlassScript;
		lastGlassScript = script;
		try {
			await applyLiquidGlassScript(script);
			return true;
		} catch (e) {
			// Uygulanamadıysa bir sonraki push aynı betiği yeniden denesin.
			if (lastGlassScript === script) lastGlassScript = previous;
			error = String(e);
			return false;
		}
	}

	function scheduleGlassScript(script: string) {
		if (glassScriptTimer) clearTimeout(glassScriptTimer);
		glassScriptTimer = setTimeout(() => {
			glassScriptTimer = null;
			const previous = lastGlassScript;
			lastGlassScript = script;
			applyLiquidGlassScript(script).catch((e) => {
				if (lastGlassScript === script) lastGlassScript = previous;
				error = String(e);
			});
		}, 140);
	}

	async function push(forceText = false) {
		try {
			const result = await applyTheme(doc);
			lastPushed = JSON.stringify(doc);
			ramp = result.ramp;
			// Kullanıcı o an kod editöründe yazıyorsa metnini ezme.
			if (editMode === "visual" || forceText) cssText = result.css;
			// Liquid Glass betiği yalnızca cam ayarları değişince yeniden
			// gönderilir; her accent slider'ında motoru yeniden kurmayalım.
			const glassScript = buildLiquidGlassScript(adv.glass);
			let glassOk = true;
			if (forceText) {
				if (glassScript !== lastGlassScript || glassScriptTimer) {
					glassOk = await applyGlassScriptNow(glassScript);
				}
			} else if (glassScript !== lastGlassScript) {
				scheduleGlassScript(glassScript);
			}
			if (glassOk) error = "";
		} catch (e) {
			error = String(e);
		}
	}

	const pushDebounced = debounce(push, 16);

	$: {
		const snapshot = JSON.stringify(doc);
		if (snapshot !== lastPushed) {
			lastPushed = snapshot;
			pushDebounced();
		}
	}

	/** Kod tarafından çözümlenen dokümanı kontrollere geri yansıtır. */
	function adoptDoc(next: ThemeDoc) {
		adopting = true;

		// Kontroller, CSS'e YAZILAN token'ların yanında yalnızca gösterim için
		// taşınanları da okuyor (bkz. `theme.ts` -> `seedTokens`). Yazılanlar
		// üstte: bir değer ikisinde birden varsa geçerli olan odur.
		const seededTokens = { ...(next.seedTokens ?? {}), ...next.tokenOverrides };
		if (next.accent) {
			accentH = next.accent[0];
			accentS = next.accent[1];
			accentL = next.accent[2];
		}
		radiusEnabled = next.controlCornerRadius !== null || next.overlayCornerRadius !== null;
		if (next.controlCornerRadius !== null) controlRadius = next.controlCornerRadius;
		if (next.overlayCornerRadius !== null) overlayRadius = next.overlayCornerRadius;

		// Hover / buton renkleri: CSS değerini kontrole geri çöz.
		hoverEnabled = HOVER_TOKENS.some((s) => seededTokens[s.token] !== undefined);
		HOVER_TOKENS.forEach((spec, i) => {
			const parsed = fromCssColor(seededTokens[spec.token] ?? "");
			if (parsed) hoverColors[i] = { hex: parsed.hex, alpha: parsed.alpha };
		});
		hoverColors = hoverColors;

		buttonsEnabled =
			BUTTON_TOKENS.some((s) => seededTokens[s.token] !== undefined) ||
			next.ruleOverrides[BUTTON_TEXT_SELECTOR] !== undefined;
		BUTTON_TOKENS.forEach((spec, i) => {
			const parsed = fromCssColor(seededTokens[spec.token] ?? "");
			if (parsed) buttonColors[i] = { hex: parsed.hex, alpha: parsed.alpha };
		});
		buttonColors = buttonColors;

		const textRule = next.ruleOverrides[BUTTON_TEXT_SELECTOR];
		if (textRule) {
			const parsed = fromCssColor(textRule.replace(/^\s*color\s*:\s*/, "").replace(/;\s*$/, ""));
			if (parsed) buttonTextHex = parsed.hex;
		}
		// Animasyon: ölçeği "normal" süreden geri hesapla.
		motionEnabled = DURATION_TOKENS.some((d) => seededTokens[d.token] !== undefined);
		const normal = seededTokens["--fds-control-normal-duration"];
		if (normal) {
			const ms = Number(normal.replace(/ms\s*$/, ""));
			if (Number.isFinite(ms)) motionScale = Number((ms / 250).toFixed(2));
		}
		if (seededTokens[EASING_TOKEN]) motionEasing = seededTokens[EASING_TOKEN];

		// --- Renk bölümleri: temanın değerleriyle doldur ve AÇ -------------------
		//
		// Bunlar daha önce `adoptDoc`ta hiç ele alınmıyordu ve sonucu ikiydi:
		//
		//   1. Bölüm kapalı kaldığı için kontrolleri `disabled`'dı ve
		//      `buildAdvTokens` onlardan hiçbir şey yazmıyordu — kullanıcının
		//      "ayarı değiştiriyorum, önizleme ve CSS güncellenmiyor" dediği
		//      durum tam olarak buydu.
		//   2. Kapalıyken renkleri sürekli SİTE VARSAYILANINA geri yazılıyor
		//      (`AdvancedSections.svelte` -> `if (!adv.text.on) …`). Yani
		//      kullanıcı bölümü elle açtığında temanın renkleri değil site
		//      varsayılanları uygulanıyor, tema gözle görülür biçimde
		//      bozuluyordu.
		//
		// Ölçüt hover/buton bölümleriyle aynı: tema bu token'lardan en az
		// birini tanımlıyorsa bölüm açılır. Tanımlamıyorsa dokunulmaz —
		// temanın hiç ilgilenmediği bir bölümü açmak, site varsayılanlarını
		// gereksiz yere CSS'e yazmak olurdu.
		const seedColorSection = (
			specs: { token: string }[],
			section: { on: boolean; colors: { hex: string; alpha: number }[] }
		) => {
			if (!specs.some((spec) => seededTokens[spec.token] !== undefined)) return;

			let seeded = false;
			specs.forEach((spec, i) => {
				const parsed = fromCssColor(seededTokens[spec.token] ?? "");
				if (!parsed) return;
				section.colors[i] = { hex: parsed.hex, alpha: parsed.alpha };
				seeded = true;
			});

			// Hiçbir değer okunamadıysa bölümü AÇMIYORUZ. Açsaydık, kontroller
			// site varsayılanlarını taşıyor olurdu ve o varsayılanlar temanın
			// okuyamadığımız değerlerinin üstüne yazılırdı — yardım etmek
			// yerine temayı bozardık.
			if (seeded) section.on = true;
		};

		seedColorSection(TEXT_TOKENS, adv.text);
		seedColorSection(SURFACE_TOKENS, adv.surface);
		seedColorSection(LINK_TOKENS, adv.links);
		seedColorSection(SYSTEM_TOKENS, adv.system);

		// --- Avatar / banner / yorumlar ------------------------------------------
		// Bunlar token değil KURAL yazıyor; değerleri kuralın gövdesinden
		// çözülüyor. Aynı gerekçeyle bölüm yalnızca gerçekten okunabildiğinde
		// açılıyor.
		// Sayısal okumalar `resolveLength` üzerinden geçiyor: temalar bu
		// değerleri `var()` ardında ve `!important` ile veriyor, düz metin
		// araması hiçbirini yakalamıyordu (bkz. `cssDecls.ts`).
		const px = (rule: string | undefined, prop: string): number | null =>
			resolveLength(rule, prop, seededTokens);

		const avatarRule = next.ruleOverrides[AVATAR_SELECTOR];
		const avatarSize = px(avatarRule, "--fds-person-picture-size");
		if (avatarSize !== null) {
			adv.avatar.size = avatarSize;
			adv.avatar.on = true;
		}

		const bannerOutline = next.ruleOverrides[BANNER_SELECTED_SELECTOR]?.match(
			/outline-color\s*:\s*([^;!]+)/i
		);
		const bannerProgress = next.ruleOverrides[BANNER_PROGRESS_SELECTOR];
		if (bannerOutline || bannerProgress) {
			if (bannerOutline) adv.banner.outlineColor = bannerOutline[1].trim();
			const height = px(bannerProgress, "height");
			if (height !== null) adv.banner.progressHeight = height;
			const radius = px(bannerProgress, "border-radius");
			if (radius !== null) adv.banner.progressRadius = radius;
			const background = bannerProgress?.match(/background\s*:\s*([^;!]+)/i);
			if (background) adv.banner.progressColor = background[1].trim();
			adv.banner.on = true;
		}

		const commentRule = next.ruleOverrides[COMMENT_SELECTOR];
		const commentFocus =
			next.ruleOverrides[`${COMMENT_INPUT_SELECTOR}:focus-within`] ??
			next.ruleOverrides[COMMENT_INPUT_SELECTOR];
		if (commentRule || commentFocus) {
			const background = commentRule?.match(/background-color\s*:\s*([^;!]+)/i);
			const parsed = background ? fromCssColor(background[1]) : null;
			if (parsed) adv.comments.bg = { hex: parsed.hex, alpha: parsed.alpha };
			const radius = px(commentRule, "border-radius");
			if (radius !== null) adv.comments.radius = radius;
			const outline = commentFocus?.match(/outline\s*:\s*[^;]*?solid\s+([^;!]+)/i);
			if (outline) adv.comments.focusColor = outline[1].trim();
			adv.comments.on = true;
		}

		// --- Gelişmiş bölümler: tüm gelişmiş ayarları ve görselleri çöz -----------
		// Adres okuma `extractUrl` üzerinden: temalar logoyu gömülü bir SVG
		// olarak veriyor ve o değerin içinde boşluk da tırnak da var —
		// karakter sınıfına dayanan eski desen hiç eşleşmiyordu
		// (bkz. `cssDecls.ts` -> `extractUrl`).
		const resolveUrl = (rule: string | undefined, tokens: Record<string, string>): string => {
			if (!rule) return "";
			// 1. Doğrudan url(...) eşleşmesi
			const direct = extractUrl(rule);
			if (direct && !direct.startsWith("var(")) return direct;

			// 2. Kural içindeki var(--değişken) başvurusu
			const varMatches = Array.from(rule.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/gi));
			for (const v of varMatches) {
				const varValue = tokens[v[1]];
				if (!varValue) continue;
				const inner = extractUrl(varValue);
				if (inner) return inner;
			}
			return "";
		};

		// Logo görselini kural, gizleme seçicisi veya öncelikli değişkenlerden çöz
		let logoImage = resolveUrl(next.ruleOverrides[LOGO_IMAGE_SELECTOR], seededTokens);
		if (!logoImage) {
			logoImage = resolveUrl(next.ruleOverrides[LOGO_IMAGE_HIDE_SELECTOR], seededTokens);
		}
		if (!logoImage) {
			const priorityVars = [
				"--url-logo",
				"--logo-url",
				"--logo-image",
				"--url-icon",
				"--icon-url",
				"--logo-src",
				"--logo"
			];
			for (const pVar of priorityVars) {
				const found = extractUrl(seededTokens[pVar] ?? "");
				if (found) {
					logoImage = found;
					break;
				}
			}
		}
		adv.logo.dataUri = logoImage;
		adv.logo.imageOn = logoImage !== "";

		const logoTextMatch = next.ruleOverrides[LOGO_TEXT_SELECTOR]?.match(
			/content\s*:\s*['"]((?:[^'"\\]|\\.)*)['"]/i
		);
		const logoText = logoTextMatch ? logoTextMatch[1].replace(/\\(["'\\])/g, "$1") : "";
		adv.logo.text = logoText;
		adv.logo.textOn = logoText !== "";

		// NEXT-GEN rozeti gizlenmiş mi? Temalar bunu rutin olarak yapıyor;
		// algılanmazsa kontrol kapalı görünür ve kullanıcı bir şeye
		// dokunduğunda rozet aniden geri gelirdi.
		adv.logo.badgeHidden = /display\s*:\s*none/i.test(
			next.ruleOverrides[LOGO_BADGE_SELECTOR] ?? ""
		);

		const logoRowRule = next.ruleOverrides[LOGO_ROW_SELECTOR] ?? "";
		const logoGap = resolveLength(logoRowRule, "gap", seededTokens);
		if (logoGap !== null) adv.logo.gap = logoGap;

		const logoImgRule = next.ruleOverrides[LOGO_IMAGE_SELECTOR] ?? "";
		const logoSize = resolveLength(logoImgRule, "width", seededTokens);
		if (logoSize !== null) adv.logo.size = logoSize;

		// Arkaplan görselini body::before, body::after, banner veya değişkenlerden çöz
		let bgImage = resolveUrl(next.ruleOverrides[`${BG_BODY_SELECTOR}::before`], seededTokens);
		if (!bgImage) {
			bgImage =
				resolveUrl(next.ruleOverrides[`${BG_BODY_SELECTOR}::after`], seededTokens) ||
				resolveUrl(next.ruleOverrides["body::before"], seededTokens) ||
				resolveUrl(next.ruleOverrides["body::after"], seededTokens) ||
				resolveUrl(next.ruleOverrides[BG_BODY_SELECTOR], seededTokens) ||
				resolveUrl(next.ruleOverrides[BG_TRANSPARENT_SELECTOR], seededTokens) ||
				resolveUrl(
					next.ruleOverrides[
						".scene-inner-content:has(.new-playlist)>.banner.gradient-scene"
					],
					seededTokens
				) ||
				resolveUrl(next.ruleOverrides[".banner.gradient-scene"], seededTokens);
		}
		if (!bgImage) {
			const priorityVars = [
				"--url-bg",
				"--bg-url",
				"--background-url",
				"--bg-image",
				"--url-background",
				"--background-image",
				"--bg-page"
			];
			for (const pVar of priorityVars) {
				const found = extractUrl(seededTokens[pVar] ?? "");
				if (found) {
					bgImage = found;
					break;
				}
			}
		}
		adv.bg.dataUri = bgImage;
		adv.bg.on = bgImage !== "";

		for (const slot of MASCOT_SLOTS) {
			const image = resolveUrl(next.ruleOverrides[slot.selector], seededTokens);
			if (image) adv.mascot.images[slot.id] = image;
			else delete adv.mascot.images[slot.id];
		}

		// Kartlar
		const cardRule = next.ruleOverrides[CARD_SELECTOR];
		if (cardRule || seededTokens["--fds-card-background-default"]) {
			adv.cards.on = true;
			if (cardRule) {
				const cardRadius = resolveLength(cardRule, "border-radius", seededTokens);
				if (cardRadius !== null) adv.cards.radius = cardRadius;
				const cardBorder = resolveLength(cardRule, "border-width", seededTokens);
				if (cardBorder !== null) adv.cards.borderWidth = cardBorder;
			}
		}

		// Kenar çubuğu
		const sidebarRule = next.ruleOverrides[SIDEBAR_SELECTOR];
		if (sidebarRule || seededTokens[SIDEBAR_SELECTED_TOKEN.token]) {
			adv.sidebar.on = true;
			if (sidebarRule) {
				// Kenar çubuğu genişliği `rem`; temalar bunu da değişkenden
				// verebiliyor.
				const sidebarWidth = resolveLength(sidebarRule, "width", seededTokens, "rem");
				if (sidebarWidth !== null) adv.sidebar.width = sidebarWidth;
			}
		}

		// Rozetler
		if (
			next.ruleOverrides[BADGE_SELECTOR] ||
			next.ruleOverrides[RELEASED_BADGE_SELECTOR] ||
			next.ruleOverrides[ENHANCED_SELECTOR]
		) {
			adv.badges.on = true;
		}

		// Gizleme ve yazı, renk anahtarından bağımsız algılanıyor: temalar
		// rozeti çoğunlukla renklerine dokunmadan kaldırıyor.
		const hidden = (selector: string) =>
			/display\s*:\s*none/i.test(next.ruleOverrides[selector] ?? "");

		adv.badges.badgeHidden = hidden(BADGE_SELECTOR);
		adv.badges.releasedHidden = hidden(RELEASED_BADGE_SELECTOR);
		adv.badges.enhancedHidden = hidden(ENHANCED_SELECTOR);

		/** `::after` kuralındaki `content: "..."` değerini geri okur. */
		const injectedText = (selector: string) => {
			const match = next.ruleOverrides[selector]?.match(
				/content\s*:\s*['"]((?:[^'"\\]|\\.)*)['"]/i
			);
			return match ? match[1].replace(/\\(["'\\])/g, "$1") : "";
		};

		adv.badges.badgeText = injectedText(BADGE_TEXT_SELECTOR);
		adv.badges.releasedText = injectedText(RELEASED_TEXT_SELECTOR);
		adv.badges.enhancedText = injectedText(ENHANCED_TEXT_SELECTOR);

		// Kaydırma çubuğu
		if (next.ruleOverrides[SCROLLBAR_SELECTOR]) {
			adv.scrollbar.on = true;
			const sbRule = next.ruleOverrides[SCROLLBAR_SELECTOR];
			const scrollbarSize = resolveLength(sbRule, "--os-size", seededTokens);
			if (scrollbarSize !== null) adv.scrollbar.size = scrollbarSize;
		}

		// Oynatıcı
		if (
			next.ruleOverrides[PLAYER_SLIDER_SELECTOR] ||
			next.ruleOverrides[PLAYER_BAR_SELECTOR] ||
			next.ruleOverrides[PLAYER_EPISODE_SELECTOR]
		) {
			adv.player.on = true;
		}

		// Tipografi / Yazı Tipi
		if (
			next.imports.length > 0 ||
			seededTokens["--fds-font-family-text"] ||
			seededTokens["--fds-font-family-display"]
		) {
			adv.typo.on = true;
			if (next.imports.length > 0) {
				const imp = next.imports[0];
				const foundIndex = FONT_PRESETS.findIndex((p) => p.importUrl === imp);
				if (foundIndex > 0) {
					adv.typo.preset = foundIndex;
				} else {
					adv.typo.preset = -1;
					adv.typo.custom = imp;
				}
			}
		}

		// Liquid Glass — token'lar varsa bölümü aç ve değerleri geri oku.
		// Hedef yüzeyler kural gövdelerinden çıkarılıyor: token'lar global
		// olduğu için hangi gruplara cam uygulandığı ancak kurallardan belli olur.
		const glassTint = fromCssColor(seededTokens["--oa-liquid-glass-tint"] ?? "");
		if (seededTokens["--oa-liquid-glass-enabled"] !== undefined || glassTint) {
			const glassNumber = (token: string, fallback: number) => {
				const value = parseFloat(seededTokens[token] ?? "");
				return Number.isFinite(value) ? value : fallback;
			};
			const glassSpecular = fromCssColor(seededTokens["--oa-liquid-glass-specular"] ?? "");
			const glassDim = fromCssColor(seededTokens["--oa-liquid-glass-dim"] ?? "");
			const glassTargets = { ...adv.glass.targets };
			for (const target of LIQUID_GLASS_TARGET_GROUPS) {
				// Kurallar `--oa-liquid-glass-*` token'larına başvurur; kart/sidebar
				// gibi başka bölümlerle birleşen gövdede de cam kuralı böyle bulunur.
				glassTargets[target.id] =
					next.ruleOverrides[liquidGlassRuleSelector(target)]?.includes(
						"--oa-liquid-glass-"
					) ?? false;
			}
			const glassLens = seededTokens["--oa-liquid-glass-lens"];
			adv.glass = {
				...adv.glass,
				on: true,
				solid: seededTokens["--oa-liquid-glass-solid"] === "1",
				lens: glassLens === undefined ? adv.glass.lens : glassLens === "1",
				tint: glassTint ? { hex: glassTint.hex, alpha: glassTint.alpha } : adv.glass.tint,
				dim: glassDim ? glassDim.alpha : adv.glass.dim,
				blur: glassNumber("--oa-liquid-glass-blur", adv.glass.blur),
				saturate: glassNumber("--oa-liquid-glass-saturate", adv.glass.saturate),
				refract: glassNumber("--oa-liquid-glass-refract-scale", adv.glass.refract),
				bezel: glassNumber("--oa-liquid-glass-bezel", adv.glass.bezel),
				specular: glassSpecular ? glassSpecular.alpha : adv.glass.specular,
				targets: glassTargets
			};
		} else if (adv.glass.on) {
			adv.glass = { ...adv.glass, on: false };
		}

		adv = adv;

		seedMode = next.mode;
		doc = next;
	}

	// Kod editöründeki her değişiklik yeni bir nesil numarası alıyor. 250 ms'lik
	// debounce süresi dolup Rust'tan yanıt geldiğinde, bu arada daha yeni bir
	// metin ya da proje/geri alma yüklemesi olmadıysa sonuç uygulanıyor. Aksi
	// hâlde eski bir `applyCssText` yanıtı yeni belgeyi ezerdi.
	let codePushGen = 0;

	function invalidateCodePush() {
		codePushGen++;
	}

	const runCodePush = debounce(async (text: string, gen: number) => {
		try {
			const next = await applyCssText(text, KNOWN_SELECTORS);
			if (gen !== codePushGen || cssText !== text) return;
			adoptDoc(next);
			error = "";
		} catch (e) {
			if (gen === codePushGen) error = String(e);
		}
	}, 250);

	function pushCode(text: string) {
		const gen = ++codePushGen;
		runCodePush(text, gen);
	}

	function onCodeChange(event: CustomEvent<string>) {
		cssText = event.detail;
		if (externalPath) externalDirty = true;
		pushCode(cssText);
	}

	// Görsel moda dönerken metni kanonik hâline getir.
	$: if (editMode === "visual") push();

	// --- Önizleme yerleşimi + viewport simülasyonu ---------------------------
	//
	// Görünüm seçicisi neden bir ŞERİT, "gerçek" bir overlay değil:
	// önizleme, ana pencereye `Window::add_child` ile eklenmiş NATIVE bir
	// webview. Native child webview her zaman host sayfanın içeriğinin üstüne
	// çizilir — üstüne konan bir HTML elemanı görünmez olur. Bu yüzden
	// `previewSlot` webview'in oturacağı alanı temsil ediyor ve seçici onun
	// ÜSTÜNDEKİ şeride yerleşiyor. `syncBounds` zaten `previewSlot`'u ölçtüğü
	// için webview kendiliğinden şeridin altında kalıyor.
	let previewSlot: HTMLDivElement;
	let viewport: "desktop" | "tablet" | "mobile" = "desktop";

	// Her ölçüm isteğine sıra numarası veriyoruz. Viewport değişimi, pencere
	// resize'ı ve ResizeObserver aynı anda tetiklenebiliyor; sıra numarası
	// sayesinde eskimiş bir ölçüm, yenisinin üstüne yazamıyor.
	let boundsSeq = 0;

	function syncBounds() {
		if (!previewSlot) return;
		const seq = ++boundsSeq;

		// Ölçümü bir sonraki kareye erteliyoruz: Svelte'in reaktif akışı DOM
		// yerleşimi tazelenmeden çalışabiliyor ve eski genişlik okunabiliyor.
		requestAnimationFrame(() => {
			if (seq !== boundsSeq || !previewSlot) return;

			const rect = previewSlot.getBoundingClientRect();
			const target = VIEWPORTS.find((v) => v.id === viewport)?.width ?? null;
			// Webview'i gerçekten daraltıyoruz: sitenin kendi medya sorguları ve
			// window.innerWidth kontrolleri böylece gerçekten tetikleniyor.
			const width = target === null ? rect.width : Math.min(target, rect.width);
			const x = rect.left + (rect.width - width) / 2;
			setPreviewBounds(x, rect.top, width, rect.height).catch((e) => (error = String(e)));
		});
	}

	$: viewport, syncBounds();

	// --- Sayfa gezinmesi -----------------------------------------------------
	let currentPath = "/";
	let customPath = "";

	const routeItems = ROUTES.map((r) => ({
		name: r.auth ? `${r.name} (giriş gerekir)` : r.name,
		value: r.path
	}));

	function go(path: string) {
		const clean = path.trim();
		if (!clean) return;
		currentPath = clean.startsWith("/") ? clean : `/${clean}`;
		previewNavigate(SITE_ORIGIN + currentPath).catch((e) => (error = String(e)));
		// Yeni sayfanın kendi mevsimsel/temasal token'ları yüklenince okunsun.
		setTimeout(refreshLiveTheme, 700);
	}

	function onRouteSelect(event: CustomEvent<{ value: string }>) {
		go(event.detail.value);
	}

	/** Yenileme sürerken düğmeyi pasifleştirmek için. */
	let reloadingPreview = false;

	/**
	 * Önizlemedeki sayfayı yeniden yükler (şeritteki yenileme düğmesi).
	 *
	 * `go(currentPath)` DEĞİL: `currentPath` yalnızca uygulamanın kendi
	 * başlattığı gezinmelerde güncelleniyor (bkz. `go`), kullanıcı önizlemenin
	 * içinde bir bağlantıya tıkladığında bayat kalıyor. Oraya gitmek "yenile"
	 * değil "son uygulama adresine dön" olurdu.
	 *
	 * `previewClearData` da değil: o çerezleri siler, yani oturumu düşürür.
	 * Yenileme sayfayı tazelemeli, kullanıcıyı çıkarmamalı.
	 */
	async function refreshPreview() {
		if (reloadingPreview) return;
		reloadingPreview = true;
		try {
			await previewReload();
			error = "";
			setTimeout(refreshLiveTheme, 700);
		} catch (e) {
			error = String(e);
		} finally {
			reloadingPreview = false;
		}
	}

	let clearingPreviewData = false;
	let previewClearedStatus = "";

	/** Önizlemenin çerezlerini ve site verisini sıfırlar (bkz. `previewClearData`). */
	async function clearPreviewData() {
		clearingPreviewData = true;
		previewClearedStatus = "";
		try {
			await previewClearData();
			currentPath = settings.defaultPreviewPath;
			await refreshLoginState();
			setTimeout(refreshLiveTheme, 700);
			previewClearedStatus = "Temizlendi.";
		} catch (e) {
			error = String(e);
		} finally {
			clearingPreviewData = false;
		}
	}

	// --- Görsel seçici (Tauri dosya sistemi) --------------------------------
	async function pickImage(): Promise<string | null> {
		try {
			const selected = await openDialog({
				multiple: false,
				filters: [{ name: "Görsel", extensions: ["png", "svg", "jpg", "jpeg", "webp", "gif", "avif"] }]
			});
			if (typeof selected !== "string") return null;
			return await readImageDataUri(selected);
		} catch (e) {
			error = String(e);
			return null;
		}
	}

	// --- Harici .css dosyası -------------------------------------------------
	// Kod editörü ya uygulamanın kendi taslağını ya da diskteki bir dosyayı
	// düzenler. İkisinde de aynı `applyCssText` yolundan geçildiği için
	// kontrol ↔ kod senkronu bozulmuyor.
	let externalPath: string | null = null;
	let externalDirty = false;
	let fileStatus = "";

	async function openExternal() {
		try {
			const selected = await openDialog({
				multiple: false,
				filters: [{ name: "CSS", extensions: ["css"] }]
			});
			if (typeof selected !== "string") return;
			const contents = await readCssFile(selected);
			externalPath = selected;
			externalDirty = false;
			editorTab = "code";
			cssText = contents;
			invalidateCodePush();
			adoptDoc(await importCssText(contents, KNOWN_SELECTORS));

			// Editöre dosyanın HAM metnini bırakmıyoruz; sistemin gerçekten
			// kullandığı metni yazıyoruz.
			//
			// Bırakıldığında üç şey birbirinden ayrışıyordu: editörde dosyanın
			// kendisi, `doc`ta çözümlenmiş belge, önizlemede o belgeden üretilen
			// CSS. Kullanıcının gördüğü "açtığım dosyanın bilgileri yanlış
			// geliyor, değiştirsem de işlenmiyor" tam olarak buydu — kod
			// editöründeki metin hiçbir şeyin kaynağı değildi.
			//
			// `push(true)` zorunlu: kod sekmesindeyken normal `push` kullanıcının
			// metnini KASTEN ezmiyor (yazarken imleç zıplamasın diye). Burada
			// ezmesi gerekiyor, çünkü henüz kullanıcının yazdığı bir şey yok.
			// GitHub'dan içe aktarma da aynı yoldan geçiyor (`handleImport`).
			await tick();
			await push(true);

			// Bu dosya artık "orijinal": kapalı bölümler ve sıfırlama düğmesi
			// site varsayılanına değil buraya dönecek.
			captureBaseline();

			fileStatus = `${selected} açıldı`;
			error = "";
		} catch (e) {
			error = String(e);
		}
	}

	async function saveExternal(saveAs = false) {
		try {
			let target = externalPath;
			if (saveAs || !target) {
				const chosen = await saveDialog({
					defaultPath: target ?? "tema.css",
					filters: [{ name: "CSS", extensions: ["css"] }]
				});
				if (typeof chosen !== "string") return;
				target = chosen;
			}
			await writeCssFile(target, cssText);
			externalPath = target;
			externalDirty = false;
			fileStatus = `${target} kaydedildi`;
			error = "";
		} catch (e) {
			error = String(e);
		}
	}

	/** Başlıktaki ⋮ menüsünden çağrılan "CSS olarak kaydet…" eylemi. */
	async function saveCssExport() {
		await saveExternal(true);
		if (fileStatus) {
			projectStatus = adv.glass.on
				? `${fileStatus} — gerçek Liquid Glass kırılması için JS betiğini de OpenAnime Desktops'a ekleyin.`
				: fileStatus;
		}
	}

	/** Liquid Glass kırılma betiğini panoya kopyalar. */
	async function copyGlassScript() {
		try {
			await navigator.clipboard.writeText(buildLiquidGlassScript(adv.glass));
			glassScriptCopied = true;
			glassScriptStatus = "Betik panoya kopyalandı.";
			if (glassCopyTimer) clearTimeout(glassCopyTimer);
			glassCopyTimer = setTimeout(() => (glassScriptCopied = false), 1800);
		} catch (e) {
			glassScriptStatus = `Betik kopyalanamadı: ${e}`;
		}
	}

	/** Liquid Glass betiğini OpenAnime Desktops için .js dosyası olarak yazar. */
	async function saveGlassScript() {
		try {
			const safeName = (projectName || "tema").replace(/[\\/:*?"<>|]+/g, "-").trim() || "tema";
			const chosen = await saveDialog({
				defaultPath: `${safeName}-liquid-glass.js`,
				filters: [{ name: "JavaScript", extensions: ["js"] }]
			});
			if (typeof chosen !== "string") return;
			await writeCssFile(chosen, buildLiquidGlassScript(adv.glass));
			glassScriptStatus = `${chosen} kaydedildi.`;
			error = "";
		} catch (e) {
			glassScriptStatus = `Betik kaydedilemedi: ${e}`;
		}
	}

	function closeExternal() {
		externalPath = null;
		externalDirty = false;
		fileStatus = "";
	}

	/** Sitenin mevcut token değerlerinden düzenlenebilir bir şablon yükler. */
	function loadStarter() {
		if (cssText.includes(STARTER_MARKER)) {
			fileStatus = "Şablon zaten yüklü.";
			return;
		}
		const next = `${cssText.trimEnd()}\n\n${starterTemplate()}`;
		cssText = next;
		pushCode(next);
		fileStatus = "Site CSS şablonu eklendi.";
	}

	async function copyCss() {
		try {
			await navigator.clipboard.writeText(cssText);
			copied = true;
			setTimeout(() => (copied = false), 1800);
		} catch (e) {
			error = String(e);
		}
	}

	function usePreset(hsl: [number, number, number]) {
		accentH = hsl[0];
		accentS = hsl[1];
		accentL = hsl[2];
		doc = { ...doc, accent: [...hsl] as [number, number, number] };
	}

	// --- Vurgu rengi: palet ve HSL kaydırıcıları tek state paylaşır ---------
	// `doc.accent` (HSL) tek gerçek kaynak. `accentHex` ondan SALT türetilir
	// (aşağıdaki `$: accentHex = ...`) — ayrı, elle senkronlanan bir state
	// değil. Önceki sürümde `accentHex` kendi başına bir `let` idi ve
	// "uygulanmış değer" (`accentApplied`) bekçisiyle elle senkronlanıyordu;
	// bu ikili state, paletten (renk alanı/hue şeridi/hex/RGB) seçilen rengin
	// H/S/L kaydırıcılarına hiç yansımamasına yol açan hataydı — türetme tek
	// yönlü olduğundan `doc` değişse bile kaydırıcıların okuduğu değer
	// (`doc.accent`) güncellenmiyor, yalnızca palet tarafı (`accentHex`)
	// güncelleniyordu. Artık ikisi de doğrudan `doc.accent`'i okuyup
	// yazdığından hangi kontrolden değişirse değişsin diğerleri anında
	// güncellenir.

	const toHexString = (rgb: number[]) =>
		"#" + rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");

	function hslToHex(hsl: [number, number, number]): string {
		return toHexString(hslToRgb(hsl[0], hsl[1], hsl[2]));
	}

	function hexToHsl(hex: string): [number, number, number] | null {
		const rgb = hexToRgb(hex);
		if (!rgb) return null;
		const [r, g, b] = rgb.map((n) => n / 255);
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const d = max - min;
		const l = (max + min) / 2;
		let h = 0;
		if (d !== 0) {
			if (max === r) h = ((g - b) / d) % 6;
			else if (max === g) h = (b - r) / d + 2;
			else h = (r - g) / d + 4;
			h *= 60;
			if (h < 0) h += 360;
		}
		const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
		return [
			Math.round(h * 10) / 10,
			Math.round(s * 1000) / 10,
			Math.round(l * 1000) / 10
		];
	}

	let accentH = DEFAULT_ACCENT[0];
	let accentS = DEFAULT_ACCENT[1];
	let accentL = DEFAULT_ACCENT[2];

	function extractSliderVal(e: any): number {
		if (typeof e?.detail === "number") return e.detail;
		if (Array.isArray(e?.detail) && typeof e.detail[1] === "number") return e.detail[1];
		if (typeof e?.target?.value !== "undefined") return Number(e.target.value);
		return 0;
	}

	function updateAccentFromSlider(h: number, s: number, l: number) {
		accentH = h;
		accentS = s;
		accentL = l;
		doc = { ...doc, accent: [h, s, l] };
	}

	$: accentHex = hslToHex(doc.accent);

	// Yeni vurgu bölümünün görünüm durumu. Renk seçici artık panelde sürekli
	// açık durmuyor (Flyout içinde); HSL/RGB ince ayarı da isteğe bağlı açılır.
	let accentPickerOpen = false;
	let accentAdvanced = false;
	let hexEditing = false;
	let hexDraft = "#ffffff";

	$: if (!hexEditing) hexDraft = accentHex;
	$: accentRgb = hexToRgb(accentHex) ?? ([255, 255, 255] as [number, number, number]);
	$: accentLuminance = (accentRgb[0] * 0.299 + accentRgb[1] * 0.587 + accentRgb[2] * 0.114) / 255;
	$: accentOnColor = accentLuminance > 0.62 ? "#111111" : "#ffffff";
	$: accentIsSiteDefault = isDocAccentSiteDefault(doc);
	$: accentDisplayRamp = RAMP_NAMES.map(
		(_, i) => ramp[i] ?? DEFAULT_ACCENT_RAMP[i] ?? `${DEFAULT_ACCENT[0]}, ${DEFAULT_ACCENT[1]}%, ${DEFAULT_ACCENT[2]}%`
	);
	$: liveThemeBadge = liveSite
		? liveSite.newYear
			? "Canlı site · Yılbaşı"
			: liveSite.mode === "light"
				? "Canlı site · Açık"
				: "Canlı site · Koyu"
		: "Site varsayılanı";
	$: accentFineSummary = `H ${Math.round(accentH)}° · S ${Math.round(accentS)}% · L ${Math.round(accentL)}%`;

	// "Varsayılan" paleti statik mavi değil, sitenin o anki canlı accent'i.
	// Özel vurgudan varsayılana dönmek isteyen kullanıcı da böylece yılbaşında
	// beyaz/gri site vurgusuna döner.
	$: accentPresets = PRESETS.map((preset, i) =>
		i === 0 && liveSite?.accent
			? { ...preset, hsl: [...liveSite.accent] as [number, number, number] }
			: preset
	);

	function onAccentPick(next: string) {
		const hsl = hexToHsl(next);
		if (!hsl) return;
		accentH = hsl[0];
		accentS = hsl[1];
		accentL = hsl[2];
		doc = { ...doc, accent: [hsl[0], hsl[1], hsl[2]] };
	}

	function commitHexInput() {
		const raw = hexDraft.trim();
		const normalized = raw.startsWith("#") ? raw : `#${raw}`;
		if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(normalized)) {
			onAccentPick(normalized);
			hexDraft = normalized.toLowerCase();
		} else {
			hexDraft = accentHex;
		}
		hexEditing = false;
	}

	function onHexInput(event: Event) {
		hexEditing = true;
		hexDraft = (event.currentTarget as HTMLInputElement).value;
	}

	function onHexKeydown(event: KeyboardEvent) {
		if (isEnter(event)) {
			(event.currentTarget as HTMLElement | null)?.blur();
		} else if (event.key === "Escape") {
			hexDraft = accentHex;
			hexEditing = false;
			(event.currentTarget as HTMLElement | null)?.blur();
		}
	}

	function updateAccentChannel(index: number, raw: string) {
		const value = Number(raw);
		if (!Number.isFinite(value)) return;
		const next: [number, number, number] = [accentRgb[0], accentRgb[1], accentRgb[2]];
		next[index] = Math.max(0, Math.min(255, Math.round(value)));
		onAccentPick(toHexString(next));
	}

	function onRgbChannelChange(index: number, event: Event) {
		updateAccentChannel(index, (event.currentTarget as HTMLInputElement).value);
	}

	// --- Sıfırlama -----------------------------------------------------------
	//
	// Sıfırlamanın üç modda da tutarlı olması için tek bir kural var:
	// **her sıfırlama `doc`'u değiştirir, sonra CSS'i yeniden ürettirir ve
	// metni her modda senkronlar.** Kontroller -> doc -> CSS zinciri zaten tek
	// yol olduğu için ham CSS ve harici dosya modları kendiliğinden takip eder;
	// tek ek iş, kod modunda metni de tazelemek (`push(true)`).

	async function afterReset() {
		// Kontrol değişiklikleri `tokenMap`/`ruleMap` üzerinden `doc`'a reaktif
		// olarak akıyor; CSS'i üretmeden önce o turun bitmesini bekliyoruz.
		await tick();
		await push(true);
		// Harici dosya açıksa diskteki hâli artık eskimiştir.
		if (externalPath) externalDirty = true;
	}

	type BuiltinSection = "appearance" | "accent" | "radius" | "hover" | "motion" | "buttons" | "raw";

	function resetSection(section: BuiltinSection) {
		const base = defaultDoc(liveSite);
		switch (section) {
			case "appearance":
				setMode(base.mode);
				doc = { ...doc, mode: base.mode };
				break;
			case "accent":
				accentH = base.accent[0];
				accentS = base.accent[1];
				accentL = base.accent[2];
				doc = {
					...doc,
					accent: [...base.accent] as [number, number, number],
					siteAccent: base.siteAccent,
					siteRamp: base.siteRamp,
					siteNewYear: base.siteNewYear
				};
				if (liveSite?.ramp.length === 7) ramp = [...liveSite.ramp];
				break;
			case "radius":
				radiusEnabled = false;
				controlRadius = SITE_DEFAULTS.controlRadius;
				overlayRadius = SITE_DEFAULTS.overlayRadius;
				break;
			case "hover":
				hoverEnabled = false;
				hoverColors = seedColors(HOVER_TOKENS, seedMode, ramp, liveTokens);
				break;
			case "motion":
				motionEnabled = false;
				motionScale = SITE_DEFAULTS.motionScale;
				motionEasing = EASINGS[0].value;
				break;
			case "buttons":
				buttonsEnabled = false;
				buttonColors = seedColors(BUTTON_TOKENS, seedMode, ramp, liveTokens);
				buttonTextHex = seedColor("--fds-text-primary", seedMode, ramp, 100, liveTokens).hex;
				break;
			case "raw":
				doc = { ...doc, rawCss: "" };
				break;
		}
		afterReset();
	}

	/** "Tümünü sıfırla" onay diyaloğu. */
	let confirmResetAll = false;
	let aboutDialogOpen = false;

	// --- Güncelleyici ----------------------------------------------------
	//
	// Kontrol mantığı burada, gösterim `UpdateDialog.svelte`'de — ikisi ayrı
	// çünkü Ayarlar sayfasındaki "Şimdi kontrol et" düğmesi de AYNI kontrolü
	// tetikleyebilmeli, sonucu ise hep buradaki tek `updateAvailable`/
	// `updateDialogOpen` çiftine yazılıyor.
	let updateAvailable: UpdateCheck | null = null;
	let updateDialogOpen = false;
	/**
	 * Ayarlar sayfasındaki elle kontrol düğmesinin durumu.
	 *
	 * `channel-empty` ayrı bir durum: "güncelsin" ile "bu kanaldan hiç sürüm
	 * çıkmamış" kullanıcı için aynı şey değil. Stable kanalı seçen biri, o
	 * kanalda henüz yayın yoksa bunu açıkça görmeli — sessizce "güncel"
	 * demek, ön-sürüm kullanan birine yanlış bilgi verirdi.
	 */
	let updateCheckStatus:
		| "idle"
		| "checking"
		| "up-to-date"
		| "channel-empty"
		| "error" = "idle";
	let updateCheckError = "";
	/** Son kontrolün kanal adı ("Stable" / "Beta" / "Alpha"). */
	let updateChannelLabel = "";

	/**
	 * @param manual Ayarlar sayfasından elle mi tetiklendi? Otomatik açılış
	 * kontrolü sessizdir (hata olursa kullanıcıyı rahatsız etmez); elle
	 * tetiklenen kontrol ise "güncel" ya da hata durumunu görünür kılmalı —
	 * aksi hâlde düğmeye basan kullanıcı hiçbir geri bildirim almaz.
	 */
	async function runUpdateCheck(manual: boolean) {
		if (manual) {
			updateCheckStatus = "checking";
			updateCheckError = "";
		}
		try {
			// Elle tetiklenen kontrolde önbellek atlanıyor: düğmeye basan
			// kullanıcı beş dakika boyunca aynı yanıtı almamalı.
			const result = await checkForUpdate(settings.updateChannel, manual);
			updateChannelLabel = result.channelLabel;

			if (result.channelEmpty) {
				updateAvailable = null;
				if (manual) {
					updateCheckStatus = "channel-empty";
					setTimeout(() => {
						if (updateCheckStatus === "channel-empty") updateCheckStatus = "idle";
					}, 6000);
				}
			} else if (result.available && result.version !== settings.updateSkipVersion) {
				updateAvailable = result;
				updateDialogOpen = true;
				updateCheckStatus = "idle";
			} else if (manual) {
				updateCheckStatus = "up-to-date";
				setTimeout(() => {
					if (updateCheckStatus === "up-to-date") updateCheckStatus = "idle";
				}, 4000);
			}
		} catch (e) {
			if (manual) {
				updateCheckStatus = "error";
				updateCheckError = String(e);
			}
			// Otomatik kontrolde sessizce yutuluyor: ağ yoksa ya da GitHub
			// erişilemezse editör kullanılamaz hâle gelmemeli.
		}
	}

	/** Açılıştan birkaç saniye sonra, arka planda, sessizce. */
	function checkForUpdatesOnStartup() {
		if (!settings.updateAutoCheck) return;
		setTimeout(() => runUpdateCheck(false), 3500);
	}

	/** "Daha Sonra Hatırlat" — bu sürümü kalıcı olarak atlar. */
	function skipUpdate() {
		if (updateAvailable?.version) {
			settings = { ...settings, updateSkipVersion: updateAvailable.version };
		}
		updateDialogOpen = false;
	}

	/**
	 * Kanal değiştiğinde durumu hemen tazeler.
	 *
	 * Atlanan sürüm de sıfırlanıyor: `updateSkipVersion` kanal bilmiyor ve
	 * beta'da ertelenen bir sürüm numarası, Stable kanalda çıkan AYNI numaralı
	 * sürümü de sessizce gizlerdi.
	 */
	function onChannelChange() {
		settings = { ...settings, updateSkipVersion: "" };
		void runUpdateCheck(true);
	}

	/**
	 * Her şeyi varsayılana döndürür — ama CSS'i YENİDEN ÜRETMEZ.
	 *
	 * Yeniden üretim (`afterReset`) bilerek ayrı: yeni proje ve içe aktarma
	 * akışları sıfırlamanın hemen ardından kendi belgelerini yüklüyor. İkisi
	 * aynı fonksiyonda olsaydı sıfırlamanın asenkron `push`'u, sonradan
	 * yüklenen belgenin CSS'ini ezebilirdi — sonuç, kullanıcının içe aktardığı
	 * temanın bir an görünüp kaybolması olurdu.
	 *
	 * `preserveMode`: `doc.mode`'u sıfırlamadan ÖNCEKİ hâliyle korur.
	 *
	 * Neden gerekli: Ayarlar -> "Düzenlenen temanın modu" kontrolü (bkz.
	 * `AppSettings.svelte` -> `onThemeModeChange`) açık proje olmadan da
	 * çalışıyor — kullanıcı bunu proje bazlı değil, önizlemenin genel bir
	 * tercihi olarak görüyor. Ama `createProject`/`handleImport` bu
	 * fonksiyonu ÇAĞIRIYOR ve `defaultDoc()` modu her zaman "dark" veriyor;
	 * `preserveMode` olmasaydı Ayarlar'da seçilen mod, kullanıcı Editör'e
	 * girip yeni/içe aktarılan tema oluşturulduğu an sessizce "Koyu"ya
	 * dönerdi. "Tümünü sıfırla" (`resetAll`) bilerek bunu kullanmıyor —
	 * o buton adı üstünde, modu da dahil HER ŞEYİ varsayılana döndürmeli.
	 */
	function resetState(preserveMode = false) {
		const base = defaultDoc(liveSite);
		const mode = preserveMode ? doc.mode : base.mode;
		// Doküman: accent, mod, yarıçaplar, import'lar, tüm ezmeler ve ham CSS.
		doc = { ...base, mode };
		seedMode = doc.mode;
		accentH = base.accent[0];
		accentS = base.accent[1];
		accentL = base.accent[2];
		ramp = liveSite?.ramp.length === 7 ? [...liveSite.ramp] : [];

		// Kontrol durumları.
		radiusEnabled = false;
		controlRadius = SITE_DEFAULTS.controlRadius;
		overlayRadius = SITE_DEFAULTS.overlayRadius;
		hoverEnabled = false;
		buttonsEnabled = false;
		motionEnabled = false;
		motionScale = SITE_DEFAULTS.motionScale;
		motionEasing = EASINGS[0].value;
		hoverColors = seedColors(HOVER_TOKENS, seedMode, ramp, liveTokens);
		buttonColors = seedColors(BUTTON_TOKENS, seedMode, ramp, liveTokens);
		buttonTextHex = seedColor("--fds-text-primary", seedMode, ramp, 100, liveTokens).hex;

		// Gelişmiş bölümlerin tamamı (logo, maskot, kenar çubuğu, oynatıcı …).
		adv = defaultAdv(seedMode, ramp, liveTokens);

		// Artık düzenlenen bir tema yok: sıfırlamanın tabanı yeniden SİTENİN
		// kendi değerleri. İçe aktarma bu çağrıdan SONRA kendi tabanını
		// koyuyor (`captureBaseline`).
		clearBaseline();

		// Karşılaştırma tamponlarını da temizle; aksi hâlde bir sonraki reaktif
		// tur "değişiklik yok" sanıp boş haritaları doc'a yazmayabilir.
		lastTokenMap = "{}";
		lastRuleMap = "{}";
	}

	async function resetAll() {
		confirmResetAll = false;
		// Sıfırlama, önceki slider hareketiyle aynı coalesce penceresine
		// düşüp onunla birleşmesin; tek ve açık etiketli bir adım olsun.
		history?.sealCoalesce();
		pendingHistoryLabel = "Tümünü sıfırla";
		resetState();

		fileStatus = externalPath
			? "Tema varsayılana döndürüldü. Diske yazmak için Kaydet'e basın."
			: "Tema varsayılana döndürüldü.";

		try {
			await afterReset();
			await tick();
		} finally {
			pendingHistoryLabel = null;
		}
	}

	// --- Proje: durum yakalama ve geri yükleme -------------------------------
	//
	// `doc` temanın kendisi, `uiState` ise kontrollerin durumu. İkisini ayrı
	// saklamak zorundayız: bir bölümün KAPALI olması ile açık ama varsayılan
	// değerde olması aynı CSS'i üretiyor. Yalnız `doc` kaydedilseydi proje
	// yeniden açıldığında kullanıcı bıraktığı yerde değil, "her şey kapalı"
	// hâlinde bulurdu kendini.
	//
	// Değişkenleri burada tek tek saymak şart: Svelte reaktif bloğun
	// bağımlılıklarını METİNDEN çıkarıyor, bir yardımcı fonksiyonun içine
	// gizlenselerdi `adv` değiştiğinde imza tazelenmezdi.
	$: uiState = {
		version: 1,
		editMode,
		editorTab,
		seedMode,
		radiusEnabled,
		controlRadius,
		overlayRadius,
		hoverEnabled,
		hoverColors,
		buttonsEnabled,
		buttonColors,
		buttonTextHex,
		motionEnabled,
		motionScale,
		motionEasing,
		adv,
		advBaseline,
		viewport,
		currentPath
	} as EditorUiState;

	// Canlı site tabanı (siteAccent/siteRamp) kullanıcının tema değişikliği
	// değil, çalışma anı altyapısı; projeyi "kaydedilmemiş" saydırmamalı.
	$: docSignature = {
		...doc,
		mode: undefined,
		siteAccent: undefined,
		siteRamp: undefined,
		siteNewYear: undefined
	};
	$: uiSignature = {
		...uiState,
		seedMode: undefined,
		viewport: undefined,
		currentPath: undefined,
		// Sekme değiştirmek projeyi "kaydedilmemiş" yapmamalı.
		editMode: undefined,
		editorTab: undefined
	};
	$: projectSignature = JSON.stringify({
		doc: docSignature,
		ui: uiSignature,
		cssText,
		externalPath
	});
	$: dirty = projectSignature !== savedSnapshot;
	$: saveStateLabel = dirty
		? "Kaydedilmemiş değişiklikler"
		: projectId
			? "Kaydedildi"
			: "Henüz kaydedilmedi";

	// --- Geri al / yinele zaman çizelgesi ------------------------------------
	//
	// `HistoryManager` saf TS modülü; burada yalnızca editör durumunun klonunu
	// alıp geri yüklüyoruz. Klon şart: Svelte kontrolleri `doc`/`adv` içindeki
	// nesneleri yerinde değiştirebiliyor, kopyalanmış anlık görüntü olmasa
	// geçmişteki kayıtlar da aynı nesneyi gösterirdi.
	function takeSnapshot(): EditorSnapshot {
		return {
			doc: structuredClone(doc),
			ui: structuredClone(uiState),
			cssText,
			externalPath,
			externalDirty
		};
	}

	function syncHistoryUi() {
		if (!history) return;
		historyState = {
			canUndo: history.canUndo,
			canRedo: history.canRedo,
			undoLabel: history.undoLabel,
			redoLabel: history.redoLabel
		};
	}

	/** Proje/import yüklemesi bittiğinde geçmişi tek kayıtla tazeler. */
	function resetHistory(snapshot?: EditorSnapshot) {
		const snap = snapshot ?? takeSnapshot();
		if (!history) history = new HistoryManager<EditorSnapshot>(snap, { maxEntries: 100 });
		else history.reset(snap);
		historyReady = true;
		historySignature = projectSignature;
		pendingHistoryLabel = null;
		syncHistoryUi();
	}

	/**
	 * İki değer arasındaki ilk farklı yaprak yolunu döndürür.
	 *
	 * Coalesce anahtarı buradan türetiliyor: accent slider'ı sürüklenirken
	 * ilk fark her zaman `doc.accent.0` olur, böylece ardışık olaylar tek geri
	 * al adımında toplanır. Bir token'ı değiştiren kontrol de aynı token adı
	 * boyunca aynı anahtarı korur.
	 */
	function firstDiffPath(
		a: unknown,
		b: unknown,
		prefix: string,
		ignoreTop?: ReadonlySet<string>
	): string | null {
		if (Object.is(a, b)) return null;
		if (
			a === null ||
			b === null ||
			typeof a !== "object" ||
			typeof b !== "object"
		) {
			return prefix;
		}
		if (Array.isArray(a) || Array.isArray(b)) {
			if (!Array.isArray(a) || !Array.isArray(b)) return prefix;
			const length = Math.max(a.length, b.length);
			for (let i = 0; i < length; i++) {
				const diff = firstDiffPath(a[i], b[i], `${prefix}.${i}`);
				if (diff) return diff;
			}
			return null;
		}
		const left = a as Record<string, unknown>;
		const right = b as Record<string, unknown>;
		const keys = [
			...Object.keys(left),
			...Object.keys(right).filter((key) => !Object.prototype.hasOwnProperty.call(left, key))
		];
		for (const key of keys) {
			// `projectSignature`nin dışarıda bıraktığı çalışma alanı tercihleri
			// (sekme, viewport, sayfa yolu, kip) geçmişte de adım/karşılaştırma
			// sebebi sayılmamalı; aksi hâlde sekme değiştirmek coalesce anahtarını
			// bozabiliyordu.
			if (prefix === "ui" && ignoreTop?.has(key)) continue;
			const diff = firstDiffPath(left[key], right[key], `${prefix}.${key}`);
			if (diff) return diff;
		}
		return null;
	}

	const HISTORY_IGNORED_UI_KEYS: ReadonlySet<string> = new Set([
		"editMode",
		"editorTab",
		"seedMode",
		"viewport",
		"currentPath"
	]);

	function historyCoalesceKey(prev: EditorSnapshot, next: EditorSnapshot): string | undefined {
		// Kod sekmesindeki değişikliklerde `cssText` anında değişir, `doc` ise
		// 250 ms'lik applyCssText yanıtıyla gelir. İkisi aynı anahtarla
		// birleşmezse tek bir yazma işlemi iki geri al adımına bölünürdü.
		if (next.ui.editorTab === "code") return "code";
		if (prev.cssText !== next.cssText) return "code";
		if (prev.externalPath !== next.externalPath) return "external";
		const docDiff = firstDiffPath(prev.doc, next.doc, "doc");
		if (docDiff) return docDiff;
		const uiDiff = firstDiffPath(prev.ui, next.ui, "ui", HISTORY_IGNORED_UI_KEYS);
		return uiDiff ?? undefined;
	}

	/** Geri al düğmesinin ipucunda ve geçmiş listesinde görünen ad. */
	function historyLabel(prev: EditorSnapshot, next: EditorSnapshot, key: string | undefined): string {
		if (key === "code") return "CSS değişikliği";
		if (key === "external") return "Harici dosya";
		const docDiff = firstDiffPath(prev.doc, next.doc, "doc");
		if (docDiff) {
			if (docDiff.startsWith("doc.accent")) return "Vurgu rengi";
			if (
				docDiff.startsWith("doc.controlCornerRadius") ||
				docDiff.startsWith("doc.overlayCornerRadius")
			) {
				return "Köşe yuvarlaklığı";
			}
			if (docDiff.startsWith("doc.tokenOverrides.")) {
				return `Token ${docDiff.slice("doc.tokenOverrides.".length)}`;
			}
			if (docDiff.startsWith("doc.ruleOverrides.")) {
				return `Kural ${docDiff.slice("doc.ruleOverrides.".length)}`;
			}
			if (docDiff.startsWith("doc.mode")) return "Tema modu";
			return "Tema değişikliği";
		}
		const uiDiff = firstDiffPath(prev.ui, next.ui, "ui", HISTORY_IGNORED_UI_KEYS);
		if (uiDiff?.startsWith("ui.adv")) return "Gelişmiş ayar";
		return "Ayar değişikliği";
	}

	function recordHistoryState() {
		if (!history) return;
		const prev = history.present;
		const next = takeSnapshot();
		const docDiff = firstDiffPath(prev.doc, next.doc, "doc");
		const externalChanged =
			prev.externalPath !== next.externalPath || prev.externalDirty !== next.externalDirty;
		const cssChanged = prev.cssText !== next.cssText;

		// Görsel modda `push()` 16 ms sonra `doc`tan kanonik CSS üretip
		// `cssText`i günceller. Ayrıca yeni rampa gelince kapalı bölümlerin
		// görünen varsayılanları (`hoverColors`, `adv.cards` gibi) tohumdan
		// tazelenir. İkisi de kullanıcı düzenlemesi değil, aynı değişikliğin
		// türevidir: `doc` ve harici dosya değişmediyse yeni bir geri al adımı
		// açmamalı, mevcut kaydın kopyasını tazelemeli. Aksi hâlde tek bir
		// vurgu değişikliği üç adıma bölünür ve ilk iki geri alma görünürde
		// hiçbir şey değiştirmezdi.
		//
		// Kod sekmesinde `cssText` değişimi kullanıcının yazdığı metindir;
		// asla türetilmiş sayılmaz (yanıt gecikirse doc farkı sonradan gelir).
		if (!docDiff && !externalChanged && !(next.ui.editorTab === "code" && cssChanged)) {
			prev.ui = next.ui;
			prev.cssText = next.cssText;
			historySignature = projectSignature;
			return;
		}

		const key = historyCoalesceKey(prev, next);
		const label = pendingHistoryLabel ?? historyLabel(prev, next, key);
		pendingHistoryLabel = null;
		history.push(next, {
			label,
			coalesceKey: key,
			// Kod düzenlemede debounce 250 ms; birkaç yavaş yanıtı da tek adımda
			// toplamak için pencereyi biraz daha geniş tutuyoruz.
			coalesceWindowMs: key === "code" ? 1500 : undefined
		});
		historySignature = projectSignature;
		syncHistoryUi();
	}


	// İzleyici: proje imzası değiştiğinde (ve yükleme/geri alma sürmüyorsa)
	// yeni bir anlık görüntü kaydeder.
	$: if (historyReady && !historySuppressed && projectSignature !== historySignature) {
		recordHistoryState();
	}

	async function applyHistorySnapshot(snap: EditorSnapshot) {
		historySuppressed = true;
		try {
			// Sekme, viewport ve önizleme sayfası çalışma alanı tercihidir; geri
			// alma kullanıcıyı başka bir sekmeye/sayfaya savurmamalı.
			const keepTab = editorTab;
			const keepViewport = viewport;
			const keepPath = currentPath;
			// Ham CSS yalnızca anlık görüntü de kod sekmesinden alındıysa ve
			// kullanıcı hâlâ kod sekmesindeyse geri gelmeli. Görsel moddaki
			// (veya görsele dönülmüş) bir geri almada `push(true)`ın ürettiği
			// kanonik CSS doğru metindir; eski türetilmiş kopyayı geri koymak
			// kod ile kontrolleri birbirinden ayırırdı.
			const restoreRawCss = keepTab === "code" && snap.ui.editorTab === "code";

			adopting = true;
			restoreUi(snap.ui);
			editorTab = keepTab;
			viewport = keepViewport;
			currentPath = keepPath;

			doc = structuredClone(snap.doc);
			if (doc.accent) {
				accentH = doc.accent[0];
				accentS = doc.accent[1];
				accentL = doc.accent[2];
			}
			cssText = snap.cssText;
			externalPath = snap.externalPath;
			externalDirty = snap.externalDirty;
			lastPushed = JSON.stringify(doc);
			invalidateCodePush();

			await tick();
			const restoredCss = snap.cssText;
			// Dokümanı önizlemeye uygula.
			await push(true);
			if (restoreRawCss && cssText !== restoredCss) cssText = restoredCss;
			await tick();
			historySignature = projectSignature;
		} finally {
			historySuppressed = false;
			syncHistoryUi();
		}
	}

	async function stepHistory(direction: "undo" | "redo") {
		if (historyBusy || !history) return;
		if (direction === "undo" ? !history.canUndo : !history.canRedo) return;
		historyBusy = true;
		try {
			const snap = direction === "undo" ? history.undo() : history.redo();
			if (snap) await applyHistorySnapshot(snap);
		} finally {
			historyBusy = false;
			syncHistoryUi();
		}
	}

	function doUndo() {
		return stepHistory("undo");
	}

	function doRedo() {
		return stepHistory("redo");
	}

	/** Slider sürüklemesi bittiğinde açık coalesce zincirini kapatır. */
	function sealHistoryCoalesce() {
		history?.sealCoalesce();
	}

	function onGlobalKeydown(event: KeyboardEvent) {
		if (view !== "editor" || modalOpen) return;
		const action = matchEditorShortcut(event);
		if (!action) return;
		const editable = isEditableShortcutTarget(event.target);
		// Metin alanlarında/CodeMirror'da Ctrl+Z yerel geri alma yığınına aittir.
		if (editable && (action === "undo" || action === "redo")) return;
		event.preventDefault();
		if (action === "undo") void doUndo();
		else if (action === "redo") void doRedo();
		else if (action === "save") saveCurrentProject();
		else if (action === "saveAs") askName();
	}

	/**
	 * Eski projelerde yeni bölüm alanları (ör. `glass`) yoktur. Kayıtlı `adv`
	 * ve tabanı varsayılanlarla birleştiriyoruz; aksi hâlde bu projeler
	 * açıldığında `adv.glass` tanımsız kalır ve panel çizilemez.
	 */
	function withAdvDefaults(saved: AdvState): AdvState {
		const defaults = defaultAdv(seedMode, ramp, liveTokens);
		const savedGlass = saved.glass ?? ({} as Partial<AdvState["glass"]>);
		return {
			...defaults,
			...saved,
			glass: {
				...defaults.glass,
				...savedGlass,
				tint: { ...defaults.glass.tint, ...(savedGlass.tint ?? {}) },
				targets: { ...defaults.glass.targets, ...(savedGlass.targets ?? {}) }
			}
		};
	}

	function restoreUi(ui: EditorUiState) {
		// Eski projelerde `editorTab` yok; kaydedilmiş kipten türetiliyor.
		editorTab = ui.editorTab ?? tabFromMode(ui.editMode ?? settings.defaultEditMode);
		seedMode = ui.seedMode ?? "dark";

		radiusEnabled = ui.radiusEnabled ?? false;
		controlRadius = ui.controlRadius ?? SITE_DEFAULTS.controlRadius;
		overlayRadius = ui.overlayRadius ?? SITE_DEFAULTS.overlayRadius;

		hoverEnabled = ui.hoverEnabled ?? false;
		if (Array.isArray(ui.hoverColors) && ui.hoverColors.length === HOVER_TOKENS.length) {
			hoverColors = ui.hoverColors;
		}

		buttonsEnabled = ui.buttonsEnabled ?? false;
		if (Array.isArray(ui.buttonColors) && ui.buttonColors.length === BUTTON_TOKENS.length) {
			buttonColors = ui.buttonColors;
		}
		buttonTextHex = ui.buttonTextHex ?? buttonTextHex;

		motionEnabled = ui.motionEnabled ?? false;
		motionScale = ui.motionScale ?? SITE_DEFAULTS.motionScale;
		motionEasing = ui.motionEasing ?? EASINGS[0].value;

		if (ui.adv) adv = withAdvDefaults(ui.adv);

		// Sıfırlamanın tabanı da projeyle birlikte geliyor. Taşınmasaydı
		// kaydedilmiş bir tema yeniden açıldığında taban sitenin
		// varsayılanlarına düşer ve ilk aç-kapada temanın değerleri silinirdi.
		// Alan yoksa (bu özellikten önce kaydedilmiş proje) taban sitedir.
		advBaseline = ui.advBaseline ? withAdvDefaults(ui.advBaseline) : null;

		viewport = ui.viewport ?? settings.defaultViewport;
		currentPath = ui.currentPath ?? settings.defaultPreviewPath;
	}

	// --- Proje: açma, oluşturma, kaydetme ------------------------------------

	async function refreshProjects() {
		try {
			projects = await listProjects();
		} catch (e) {
			error = String(e);
		}
	}

	/** Editörü, kaydedilmiş bir projenin tam durumuna getirir. */
	async function applyProject(project: Project) {
		historySuppressed = true;
		try {
			editingTitle = false;
			projectId = project.id;
			projectName = project.name;
			projectSource = project.source;
			coverImage = project.coverImage;
			projectCreatedAt = project.createdAt;
			projectUpdatedAt = project.updatedAt;
			externalPath = project.externalPath;
			externalDirty = false;
			cssText = project.cssText;
			invalidateCodePush();

			// Kontrol durumu bozuksa (elle düzenlenmiş ya da eski sürüm) temayı yine
			// de yüklüyoruz — kullanıcı çalışmasını asla kaybetmemeli.
			if (isUiState(project.ui)) {
				restoreUi(project.ui);
			} else {
				projectStatus = "Kontrol durumu okunamadı; tema yüklendi, kontroller varsayılana döndü.";
			}

			// `adoptDoc`'takiyle aynı gerekçe: kaydedilen belgeyi TEMEL al, bir
			// sonraki reaktif turda kontrollerden yeniden üretip ezme.
			//
			// Proje eski bir mevsimde kaydedilmiş olabilir: canlı tabanı güncel
			// siteyle eşitle, varsayılan vurgu kullanıcı dokunmamışsa yeni tabana
			// taşınsın (özel vurgu korunur).
			const reconciled = reconcileDocWithLive(project.doc, liveSite).doc;
			adopting = true;
			doc = reconciled;
			if (reconciled.accent) {
				accentH = reconciled.accent[0];
				accentS = reconciled.accent[1];
				accentL = reconciled.accent[2];
			}
			lastPushed = JSON.stringify(reconciled);

			await tick();
			await push(true);
			go(currentPath);
			await tick();
			resetHistory();
		} finally {
			historySuppressed = false;
		}
	}

	async function openProject(id: string) {
		try {
			const project = await loadProject(id);
			await applyProject(project);
			hasOpenProject = true;
			view = "editor";

			// İmzayı bir tur sonra alıyoruz: `applyProject` içindeki yeniden
			// üretim kontrollerden bir tur daha reaktif akış tetikleyebiliyor ve
			// erken alınan imza projeyi hemen "değişmiş" gösterirdi.
			await tick();
			savedSnapshot = projectSignature;
			error = "";
		} catch (e) {
			error = String(e);
		}
	}

	/** Sıfırdan yeni bir tema. Henüz diskte yok; ilk kaydetmede oluşur. */
	async function createProject() {
		historySuppressed = true;
		try {
			editingTitle = false;
			invalidateCodePush();
			// `true`: Ayarlar'da seçilen önizleme modu (bkz. `resetState` başlığı)
			// yeni temaya taşınsın, sessizce "Koyu"ya dönmesin.
			resetState(true);
			projectId = "";
			projectName = "Yeni tema";
			projectSource = null;
			coverImage = null;
			projectCreatedAt = 0;
			projectUpdatedAt = 0;
			externalPath = null;
			externalDirty = false;
			fileStatus = "";
			projectStatus = "";

			editorTab = tabFromMode(settings.defaultEditMode);
			viewport = settings.defaultViewport;
			currentPath = settings.defaultPreviewPath;

			// CSS'i burada üretiyoruz ki `cssText` yerine oturmuş olsun; aksi hâlde
			// aşağıdaki imza henüz boş metinle alınır ve proje daha ilk karede
			// "kaydedilmemiş değişiklik" gibi görünürdü.
			await afterReset();
			go(currentPath);

			hasOpenProject = true;
			view = "editor";
			await tick();
			// Dokunulmamış yeni bir tema "kaydedilmemiş değişiklik" sayılmasın.
			savedSnapshot = projectSignature;
			resetHistory();
		} finally {
			historySuppressed = false;
		}
	}

	let namingOpen = false;
	let nameValue = "";
	/** Ad sorulduktan sonra yapılacak iş (ör. ana ekrana dönmek). */
	let afterSave: (() => void) | null = null;

	function askName(next: (() => void) | null = null) {
		nameValue = projectName;
		afterSave = next;
		namingOpen = true;
	}

	async function confirmName() {
		const name = nameValue.trim();
		if (!name) return;
		projectName = name;
		namingOpen = false;
		await persistProject();
		const next = afterSave;
		afterSave = null;
		next?.();
	}

	/** Projeyi diske yazar. Ad yoksa çağıran taraf önce `askName` demeli. */
	async function persistProject() {
		try {
			const saved = await saveProject({
				id: projectId,
				name: projectName,
				createdAt: 0,
				updatedAt: 0,
				doc,
				ui: uiState,
				cssText,
				externalPath,
				source: projectSource,
				coverImage
			});
			projectId = saved.id;
			projectName = saved.name;
			projectCreatedAt = saved.createdAt;
			projectUpdatedAt = saved.updatedAt;
			savedSnapshot = projectSignature;
			history?.markSaved();
			projectStatus = `"${saved.name}" kaydedildi.`;
			error = "";
			await refreshProjects();
		} catch (e) {
			error = String(e);
		}
	}

	/** Editördeki "Projeyi kaydet" düğmesi. */
	function saveCurrentProject() {
		if (!projectId) askName();
		else persistProject();
	}

	// --- Görünümler arası geçiş ---------------------------------------------

	let confirmLeave = false;
	let pendingView: NavId = "home";
	let pendingAction: (() => void) | null = null;

	/**
	 * Editörden ayrılırken kaydedilmemiş işi korur.
	 *
	 * Üç yol var ve hangisinin seçileceği ayarlara bağlı:
	 *   · otomatik kaydet açık + proje diskte  -> sessizce kaydet, geç
	 *   · otomatik kaydet açık + yeni proje    -> ad sor (adsız kaydedilemez)
	 *   · otomatik kaydet kapalı               -> ne yapılacağını sor
	 */
	// --- Editöre başlama seçicisi -------------------------------------------
	//
	// Açık tema yokken Editör'e girildiğinde çıkar. Dört yol da ana ekrandakiyle
	// (ya da, mevcut temada, ana ekranın "Kayıtlı temalar" listesiyle) AYNI
	// işleyicilere bağlı; burada ikinci bir uygulama yolu yok.
	let starterOpen = false;
	let githubImportOpen = false;
	/** Editörden/starter diyalogundan açılan tema paketi içe aktarma. */
	let packageImportOpen = false;
	/** Tema paketi dışa aktarma diyaloğu (ana ekrandan ya da editörden). */
	let exportOpen = false;
	let exportName = "Tema";
	let exportDoc: ThemeDoc = doc;
	let exportUi: EditorUiState | undefined = undefined;
	let exportCss = "";
	let exportCover: string | null = null;
	let exportSource: string | null = null;
	let exportCreatedAt: number | undefined = undefined;
	let exportUpdatedAt: number | undefined = undefined;
	/** WCAG kontrast + CSS kalite denetimi diyaloğu. */
	let auditOpen = false;
	/** Denetim diyaloğuna verilen etkin token haritası (reaktif türetilir). */
	let auditTokens: TokenMap = {};

	/**
	 * "Mevcut bir temayı düzenle" — seçiciyi kaydırma listesine çeviren adım.
	 *
	 * Diyalog her kapandığında (hangi yoldan olursa olsun: bir eylem seçildi,
	 * "Geri" ya da "Vazgeç") sıfırlanıyor; aksi hâlde bir sonraki açılışta
	 * kullanıcı üç düğme yerine bıraktığı yerdeki proje listesini görürdü.
	 */
	let pickingExisting = false;
	$: if (!starterOpen) pickingExisting = false;

	function startNew() {
		starterOpen = false;
		createProject();
	}

	/**
	 * GitHub'ın kendi içe aktarma diyaloğunu doğrudan açar.
	 *
	 * Araya "bağlantıyı gir" diye ikinci bir diyalog konmuyor: o diyalog zaten
	 * bağlantıyı, dosya seçimini ve proje adını soruyor
	 * (`GithubImportDialog.svelte`). İkincisi yalnızca bir tıklama fazlası
	 * olurdu.
	 */
	function startFromGithub() {
		starterOpen = false;
		githubImportOpen = true;
	}

	function startFromFile() {
		starterOpen = false;
		openFileFromHome();
	}

	function startFromPackage() {
		starterOpen = false;
		packageImportOpen = true;
	}

	function startFromExisting(id: string) {
		starterOpen = false;
		openProject(id);
	}

	/** "Oluşturma" tarihi — `formatUpdated` gibi göreli değil, MUTLAK tarih.
	 * Ne zaman oluşturulduğunu bilmek isteyen biri için "3 ay önce" değil
	 * gerçek tarih anlamlı; göreli biçim zaten "En son güncelleme" satırında
	 * kullanılıyor, ikisi aynı olsaydı satırlar birbirinin tekrarı olurdu. */
	function formatCreated(ms: number): string {
		if (!ms) return "";
		return new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
	}

	async function navigate(next: NavId) {
		if (next === view) return;

		// Editör açık bir tema gerektirir. Hangi eylemin çalışacağı
		// `settings.editorStartupAction`'a bağlı (bkz. Ayarlar -> Tema editörü);
		// "ask" dışındaki üç seçenek seçiciyi hiç göstermeden doğrudan o eylemi
		// başlatıyor.
		if (next === "editor" && !hasOpenProject) {
			// Hızlı başlama kapalıysa (varsayılan) ya da açık olup "Her zaman
			// sor" seçiliyse davranış aynı: seçici çıkar.
			const action = settings.editorQuickStart ? settings.editorStartupAction : "ask";
			switch (action) {
				case "new":
					startNew();
					break;
				case "github":
					startFromGithub();
					break;
				case "file":
					startFromFile();
					break;
				default:
					starterOpen = true;
			}
			return;
		}

		if (view === "editor" && dirty) {
			// Otomatik kaydetme açıksa hiç sormuyoruz — proje diskteyse
			// sessizce kaydedip geçiyoruz, henüz hiç kaydedilmemişse (ad yok)
			// tek eksik bilgiyi (adı) soruyoruz ve devam ediyoruz. İkisinde de
			// "kaydedilsin mi?" sorusu çıkmıyor; kullanıcı bu ayarı zaten o
			// soruyu istemediği için açtı.
			if (settings.autoSaveOnLeave) {
				if (projectId) {
					persistProject().then(() => (view = next));
				} else {
					askName(() => (view = next));
				}
				return;
			}

			// Kapalıyken ne yapılacağını soruyoruz; "Kaydet" derse ad kutusu
			// (gerekiyorsa) oradan açılır.
			pendingAction = null;
			pendingView = next;
			confirmLeave = true;
			return;
		}

		view = next;
	}

	/**
	 * Başlık çubuğundaki geri oku (yalnızca Editör'de görünür — bkz.
	 * `TitleBar` -> `onBack`). `navigate("home")` ile aynı: kaydedilmemiş
	 * değişiklik varsa kaydet/çık sorusu çıkar, otomatik kaydetme açıksa
	 * sessizce kaydedip döner.
	 */
	function backToHome() {
		navigate("home");
	}

	function runWithUnsavedGuard(action: () => void) {
		if (view === "editor" && dirty) {
			if (settings.autoSaveOnLeave) {
				if (projectId) persistProject().then(action);
				else askName(action);
				return;
			}
			pendingAction = action;
			confirmLeave = true;
			return;
		}
		action();
	}

	function leaveWithoutSaving() {
		confirmLeave = false;
		savedSnapshot = projectSignature; // bir daha sormasın
		if (pendingAction) {
			const action = pendingAction;
			pendingAction = null;
			action();
			return;
		}
		view = pendingView;
	}

	function saveAndLeave() {
		confirmLeave = false;
		if (pendingAction) {
			const action = pendingAction;
			pendingAction = null;
			if (projectId) persistProject().then(action);
			else askName(action);
			return;
		}
		if (projectId) persistProject().then(() => (view = pendingView));
		else askName(() => (view = pendingView));
	}

	// --- Ana ekran eylemleri -------------------------------------------------

	async function handleRename(id: string, name: string) {
		try {
			await renameProject(id, name);
			if (id === projectId) projectName = name;
			await refreshProjects();
		} catch (e) {
			error = String(e);
		}
	}

	async function handleDelete(id: string) {
		try {
			await deleteProject(id);
			// Açık proje silindiyse artık diskte karşılığı yok; kaydedilmemiş
			// çalışmaya dönüştürüyoruz ki bir sonraki kaydetme yeni dosya açsın.
			if (id === projectId) {
				projectId = "";
				savedSnapshot = "";
			}
			await refreshProjects();
		} catch (e) {
			error = String(e);
		}
	}

	/** Ana ekrandaki "⋮" menüsünden: kapak görseli seç/değiştir. */
	async function handleSetCover(id: string) {
		try {
			const dataUri = await pickImage();
			if (!dataUri) return;
			const project = await loadProject(id);
			project.coverImage = dataUri;
			await saveProject(project);
			if (id === projectId) coverImage = dataUri;
			await refreshProjects();
		} catch (e) {
			error = String(e);
		}
	}

	/** Ana ekrandaki "⋮" menüsünden: kapak görselini kaldırıp varsayılan önizlemeye dön. */
	async function handleRemoveCover(id: string) {
		try {
			const project = await loadProject(id);
			project.coverImage = null;
			await saveProject(project);
			if (id === projectId) coverImage = null;
			await refreshProjects();
		} catch (e) {
			error = String(e);
		}
	}

	/** Ana ekrandaki "⋮" menüsünden: projeyi editöre girmeden tek seferlik .css olarak dışa aktarır. */
	async function handleExportCss(id: string) {
		try {
			const project = await loadProject(id);
			const chosen = await saveDialog({
				defaultPath: `${project.name}.css`,
				filters: [{ name: "CSS", extensions: ["css"] }]
			});
			if (typeof chosen !== "string") return;
			await writeCssFile(chosen, project.cssText);
			projectStatus = `"${chosen}" kaydedildi.`;
			error = "";
		} catch (e) {
			error = String(e);
		}
	}

	/** Editördeki açık temayı paket diyaloğuna doldurur. */
	function openExportDialog() {
		exportName = projectName || "Tema";
		// Klon: diyalog açıkken arka planda bir reaktif tur `doc`/`ui` içindeki
		// nesneleri değiştirse bile dışa aktarılan anlık görüntü sabit kalsın.
		exportDoc = structuredClone(doc);
		exportUi = structuredClone(uiState);
		exportCss = cssText;
		exportCover = coverImage;
		exportSource = projectSource;
		exportCreatedAt = projectCreatedAt || undefined;
		exportUpdatedAt = projectUpdatedAt || undefined;
		exportOpen = true;
	}

	/** Ana ekrandaki "⋮" menüsünden: kayıtlı projeyi paket diyaloğunda aç. */
	async function handleExportPackage(id: string) {
		try {
			const project = await loadProject(id);
			exportName = project.name;
			exportDoc = project.doc;
			exportUi = isUiState(project.ui) ? project.ui : undefined;
			exportCss = project.cssText;
			exportCover = project.coverImage;
			exportSource = project.source;
			exportCreatedAt = project.createdAt || undefined;
			exportUpdatedAt = project.updatedAt || undefined;
			exportOpen = true;
			error = "";
		} catch (e) {
			error = String(e);
		}
	}

	/**
	 * `.oatheme.json` ya da paylaşım kodundan doğrulanmış paketi içe aktarır.
	 *
	 * GitHub/CSS içe aktarımıyla aynı yolu izliyor: sıfırla → belgeyi yerleştir →
	 * yeni proje olarak kaydet. Pakette `ui` varsa kontrol durumu (bölümlerin
	 * açık/kapalı hâli, seçili sekmeler) korunur; yoksa `adoptDoc` dokümandan
	 * türetir.
	 */
	async function handleImportPackage(pkg: ThemePackage) {
		historySuppressed = true;
		try {
			invalidateCodePush();
			resetState(true);
			await tick();

			const pkgUi: EditorUiState | null = pkg.ui && isUiState(pkg.ui) ? pkg.ui : null;
			adopting = true;
			adoptDoc(structuredClone(pkg.doc));
			if (pkgUi) restoreUi(pkgUi);
			if (!pkgUi) {
				editorTab = "basic";
				viewport = settings.defaultViewport;
				currentPath = settings.defaultPreviewPath;
			}

			if (doc.accent) {
				accentH = doc.accent[0];
				accentS = doc.accent[1];
				accentL = doc.accent[2];
			}

			projectId = "";
			projectName = pkg.name?.trim() || "İçe aktarılan tema";
			projectSource = pkg.source ?? null;
			coverImage = pkg.cover ?? null;
			projectCreatedAt = pkg.createdAt ?? 0;
			projectUpdatedAt = pkg.updatedAt ?? 0;
			externalPath = null;
			externalDirty = false;
			fileStatus = "";

			await tick();
			await push(true);
			captureBaseline();
			go(currentPath);

			hasOpenProject = true;
			view = "editor";

			await persistProject();
			projectStatus = `"${projectName}" içe aktarıldı ve proje olarak kaydedildi.`;
			error = "";
			await tick();
			resetHistory();
		} catch (e) {
			error = String(e);
		} finally {
			historySuppressed = false;
		}
	}

	/**
	 * Denetim için etkin token haritası: katalog varsayılanları → canlı site
	 * değerleri → güncel accent rampası → doküman tohumları/ezmeleri.
	 * Sıra önemli; son yazan gerçek önizlemedeki değeri taşır.
	 */
	function buildAuditTokenMap(
		activeDoc: ThemeDoc,
		live: Record<string, string> | undefined,
		activeRamp: string[]
	): TokenMap {
		const mode =
			activeDoc.mode === "system"
				? typeof window !== "undefined" &&
					window.matchMedia("(prefers-color-scheme: light)").matches
					? "light"
					: "dark"
				: activeDoc.mode;
		const map: TokenMap = {};
		for (const token of FDS_TOKENS) {
			const value = catalogDefault(token.name, mode);
			if (value !== undefined) map[token.name] = value;
		}
		if (live) {
			for (const [name, value] of Object.entries(live)) map[name] = value;
		}
		const rampValues = activeRamp.length === 7 ? activeRamp : DEFAULT_ACCENT_RAMP;
		RAMP_NAMES.forEach((name, index) => {
			const value = rampValues[index];
			if (value) map[`--fds-${name}`] = value;
		});
		if (activeDoc.seedTokens) Object.assign(map, activeDoc.seedTokens);
		if (activeDoc.tokenOverrides) Object.assign(map, activeDoc.tokenOverrides);
		return map;
	}

	// Token haritası yalnızca diyalog açıkken hesaplanır: katalog çözümü
	// yüzlerce token'ı kapsıyor, slider sürüklerken her karede yapılmasın.
	$: auditTokens = auditOpen ? buildAuditTokenMap(doc, liveTokens, ramp) : {};

	function updateAdvColorSection(
		key: "text" | "surface" | "links" | "system",
		index: number,
		hex: string
	) {
		const section = adv[key];
		const colors = section.colors.map((color, i) =>
			i === index ? { hex, alpha: 100 } : color
		);
		if (key === "text") adv = { ...adv, text: { ...adv.text, on: true, colors } };
		else if (key === "surface") adv = { ...adv, surface: { ...adv.surface, on: true, colors } };
		else if (key === "links") adv = { ...adv, links: { ...adv.links, on: true, colors } };
		else adv = { ...adv, system: { ...adv.system, on: true, colors } };
	}

	/**
	 * Denetim diyaloğundan gelen erişilebilir renk önerisini yürürlükteki
	 * kontrol durumuna yazar. Token bir bölüm tarafından sahipleniliyorsa
	 * doğrudan `doc.tokenOverrides`a yazmak yeterli değildir: bir sonraki
	 * kontrol turu sahiplenilen anahtarları silip `tokenMap`ten yeniden
	 * üretir. Bu yüzden bilinen gruplar ilgili renk yuvasına yönlendiriliyor.
	 */
	function applyAuditFix(token: string, hex: string) {
		const opaque = { hex, alpha: 100 };
		const hoverIndex = HOVER_TOKENS.findIndex((spec) => spec.token === token);
		if (hoverIndex >= 0) {
			hoverEnabled = true;
			hoverColors = hoverColors.map((color, i) => (i === hoverIndex ? opaque : color));
			return;
		}
		const buttonIndex = BUTTON_TOKENS.findIndex((spec) => spec.token === token);
		if (buttonIndex >= 0) {
			buttonsEnabled = true;
			buttonColors = buttonColors.map((color, i) => (i === buttonIndex ? opaque : color));
			return;
		}
		const groups: {
			key: "text" | "surface" | "links" | "system";
			tokens: { token: string }[];
		}[] = [
			{ key: "text", tokens: TEXT_TOKENS },
			{ key: "surface", tokens: SURFACE_TOKENS },
			{ key: "links", tokens: LINK_TOKENS },
			{ key: "system", tokens: SYSTEM_TOKENS }
		];
		for (const group of groups) {
			const index = group.tokens.findIndex((spec) => spec.token === token);
			if (index >= 0) {
				updateAdvColorSection(group.key, index, hex);
				return;
			}
		}
		if (token === SIDEBAR_SELECTED_TOKEN.token) {
			adv = { ...adv, sidebar: { ...adv.sidebar, on: true, selected: opaque } };
			return;
		}
		// Hiçbir kontrolün sahiplenmediği bir token: doğrudan ezme yaz.
		doc = { ...doc, tokenOverrides: { ...doc.tokenOverrides, [token]: hex } };
	}

	/**
	 * GitHub'dan çekilen CSS'i içe aktarır.
	 *
	 * Eşlemeyi Rust yapıyor (`import_css_text` -> `parse_foreign_css`):
	 * `--fds-*` token'ları ve tanınan selector'lar kontrollere bağlanıyor,
	 * geri kalan her kural ham CSS'te olduğu gibi korunuyor.
	 */
	async function handleImport(payload: { css: string; name: string; source: string }) {
		historySuppressed = true;
		try {
			invalidateCodePush();
			// `resetAll` değil: onun asenkron yeniden üretimi, aşağıda yüklenen
			// temanın CSS'ini ezebilirdi (bkz. `resetState` başlığındaki not).
			// `true`: Ayarlar'daki önizleme modu, içe aktarılan CSS modu
			// belirtmiyorsa korunsun.
			resetState(true);
			await tick();

			const next = await importCssText(payload.css, KNOWN_SELECTORS);
			adoptDoc(next);

			projectId = "";
			projectName = payload.name;
			projectSource = payload.source;
			coverImage = null;
			projectCreatedAt = 0;
			projectUpdatedAt = 0;
			externalPath = null;
			externalDirty = false;
			editorTab = "basic";
			viewport = settings.defaultViewport;
			currentPath = settings.defaultPreviewPath;

			await tick();
			await push(true);

			// İçe aktarılan tema artık "orijinal": kapalı bölümler ve sıfırlama
			// düğmesi site varsayılanına değil buraya döner.
			captureBaseline();

			go(currentPath);

			hasOpenProject = true;
			view = "editor";

			// İçe aktarılan tema doğrudan bir proje olarak kaydedilir; kullanıcı
			// adını zaten diyalogda onayladı.
			await persistProject();
			projectStatus = `"${payload.name}" içe aktarıldı ve proje olarak kaydedildi.`;
			error = "";
			await tick();
			resetHistory();
		} catch (e) {
			error = String(e);
		} finally {
			historySuppressed = false;
		}
	}

	/** Ana ekrandan doğrudan bir .css dosyası açmak. */
	async function openFileFromHome() {
		historySuppressed = true;
		try {
			invalidateCodePush();
			await openExternal();
			if (!externalPath) return;
			projectId = "";
			projectName = externalPath.split(/[\\/]/).pop()?.replace(/\.css$/i, "") || "Harici tema";
			projectSource = null;
			coverImage = null;
			projectCreatedAt = 0;
			projectUpdatedAt = 0;
			editorTab = tabFromMode(settings.defaultEditMode);
			viewport = settings.defaultViewport;
			currentPath = settings.defaultPreviewPath;
			hasOpenProject = true;
			view = "editor";
			await tick();
			savedSnapshot = projectSignature;
			resetHistory();
		} finally {
			historySuppressed = false;
		}
	}

	/**
	 * Uygulama içi giriş diyaloğunu açar.
	 *
	 * Görünümü DEĞİŞTİRMİYOR: kullanıcı hangi ekrandaysa diyalog orada açılır.
	 * Önceki sürüm editöre atlayıp önizlemeyi gösteriyordu; hem gereksizdi hem
	 * de ekranın görünen kısmını bozuyordu (önizleme diyaloğun üstüne çizilir).
	 *
	 * Kullanıcı açısından önizlemenin girişle bir ilgisi yok. Teknik olarak
	 * yine gerekli ama görünmeden: `POST /user/auth` Vanguard geçidinin
	 * arkasında ve `Gateway-Token` başlığı yalnızca sitenin `/osc.wasm` ile
	 * imzalanan yamalı `fetch`'i tarafından eklenebiliyor — doğrudan istek
	 * 401 + "Unauthorized access is denied by OpenAnime Vanguard." dönüyor
	 * (curl ile doğrulandı). Yani önizleme sayfası isteğin "posta kutusu";
	 * yüklü olması yeter, görünür olması gerekmiyor. Hesap kartı da aynı
	 * köprüyü aynı şekilde, önizleme gizliyken kullanıyor.
	 */
	function openLoginDialog() {
		loginDialogOpen = true;
	}

	let loginDialogOpen = false;

	/**
	 * Giriş QR/parola akışından bağımsız olarak çerezde oturum görüldüğü anda
	 * açık giriş diyaloğunu kapat.
	 *
	 * Normalde `onSuccess` diyaloğu zaten kapatıyor; ancak köprü olayı gecikirse
	 * ya da kaybolursa (ör. önizleme gizliyken) arka plandaki oturum yoklaması
	 * `loggedIn`i true yapıyor ve modal QR ekranında asılı kalıyordu. Bu
	 * eşik, oturumun gerçekten kurulduğu anda diyaloğu kendi kendine kapatır.
	 */
	$: if (loginDialogOpen && loggedIn) {
		loginDialogOpen = false;
	}

	/** Giriş başarılı: oturum durumunu hemen tazele, 3 sn'lik anketi bekleme. */
	async function onLoginSuccess() {
		loginDialogOpen = false;
		await refreshLoginState();
	}

	/**
	 * Çıkış tamamlandı: oturum durumunu hemen tazele.
	 *
	 * Kısa bir bekleme var, çünkü köprü çerezleri sildikten sonra önizlemeyi
	 * yeniliyor (bkz. `preview_init.js` -> `__OA_API_LOGOUT__`). Hemen
	 * sorsaydık `preview_login_state` çerez kavanozunu yenileme başlamadan
	 * okuyabilir ve kullanıcıyı hâlâ giriş yapmış gösterebilirdi. 3 sn'lik
	 * anket zaten yakalardı ama arayüzün o kadar geç tepki vermesi yanlış
	 * görünürdü.
	 */
	async function onLoggedOut() {
		clearAccountState();
		loggedIn = false;
		await new Promise((resolve) => setTimeout(resolve, 250));
		await refreshLoginState();
	}

	/**
	 * Kayıt / parola sıfırlama / QR / e-posta doğrulama için sitenin kendisine
	 * bırakır. Giriş diyaloğunun aksine BURADA önizlemeye geçiyoruz — kullanıcı
	 * o akışları sitede kendisi tamamlayacak, yani önizlemeyi görmesi gerekiyor.
	 */
	function openSiteForAuth() {
		loginDialogOpen = false;
		hasOpenProject = true;
		view = "editor";
		go("/");
	}

	// --- Önizlemedeki oturum durumu ------------------------------------------
	//
	// Giriş, önizleme webview'inin İÇİNDE yapılıyor. Durumu sayfadan mesajla
	// öğrenmiyoruz; Rust, webview'in çerez kavanozunu doğrudan okuyor — bu
	// yolun hiçbir IPC'ye ihtiyacı yok.
	//
	// Not: o webview'e artık ÇOK DAR bir IPC yüzeyi açıldı (yalnızca
	// `core:event:allow-emit`, yalnızca https://openani.me — bkz.
	// `src-tauri/capabilities/preview-bridge.json`). PLAN.md §2.4'teki uyarı
	// hiçbir şey açmamayı öneriyordu, ama hesap bilgisi başka türlü
	// alınamıyor: api.openani.me'nin "Vanguard" geçidi `Gateway-Token`
	// başlığı olmayan her isteği 401'liyor ve o başlık yalnızca sayfanın
	// kendi wasm imzasıyla üretilebiliyor. Bu yüzden bu durum sorgusu
	// özellikle eski (çerez okuyan) yolunda bırakıldı.
	let loggedIn = false;
	let loginTimer: ReturnType<typeof setInterval> | null = null;
	let accountInfo: AccountInfo | null = null;
	let accountLoading = false;
	let accountError = "";
	let accountLoggingOut = false;
	let accountMenuOpen = false;
	let accountRetryTimer: ReturnType<typeof setTimeout> | null = null;
	let accountRetryCount = 0;
	const ACCOUNT_RETRY_DELAYS = [3000, 6000, 10000];

	function clearAccountState() {
		if (accountRetryTimer) {
			clearTimeout(accountRetryTimer);
			accountRetryTimer = null;
		}
		accountRetryCount = 0;
		accountInfo = null;
		accountError = "";
	}

	async function refreshAccountInfo(silent = false) {
		if (!loggedIn || accountLoading) return;
		accountLoading = true;
		if (!silent) accountError = "";
		try {
			const info = await fetchAccountInfo();
			if (!loggedIn) return;
			accountInfo = info;
			accountError = "";
			accountRetryCount = 0;
			if (accountRetryTimer) {
				clearTimeout(accountRetryTimer);
				accountRetryTimer = null;
			}
		} catch (e) {
			if (!loggedIn) return;
			accountError = String(e);
			// Açılışta gizli önizlemenin Vanguard geçidi henüz hazır olmayabiliyor;
			// sınırlı sayıda sessiz yeniden deneme ile avatar otomatik gelsin.
			if (!accountInfo && accountRetryCount < ACCOUNT_RETRY_DELAYS.length) {
				const delay = ACCOUNT_RETRY_DELAYS[accountRetryCount++];
				if (accountRetryTimer) clearTimeout(accountRetryTimer);
				accountRetryTimer = setTimeout(() => {
					accountRetryTimer = null;
					void refreshAccountInfo(true);
				}, delay);
			}
		} finally {
			accountLoading = false;
		}
	}

	async function handleHeaderLogout() {
		if (accountLoggingOut) return;
		accountLoggingOut = true;
		try {
			await accountLogout();
			accountMenuOpen = false;
			await onLoggedOut();
		} catch (e) {
			error = String(e);
		} finally {
			accountLoggingOut = false;
		}
	}

	$: if (loggedIn && !accountInfo && !accountLoading && accountRetryCount === 0 && !accountRetryTimer) {
		void refreshAccountInfo(true);
	}
	$: if (!loggedIn && (accountInfo || accountError || accountRetryTimer || accountRetryCount > 0)) {
		clearAccountState();
	}
	/**
	 * O an devam eden bir oturum yoklaması var mı?
	 *
	 * `setInterval` önceki çağrının bitip bitmediğine bakmıyor: yoklama
	 * takılırsa 3 saniyede bir üstüne bir yenisi biniyordu. Karşılığı olan
	 * `preview_login_state` async bir komut ve içindeki `cookies_for_url`
	 * Windows'ta bloklayabiliyor (bkz. `lib.rs`'teki uzun not, wry#583) —
	 * yani biriken her çağrı async komutları çalıştıran iş parçacıklarından
	 * birini tutuyor. Havuz dolduğunda `account_login` dâhil BÜTÜN async
	 * komutlar hiç çalışmıyor ve giriş diyaloğu asla yanıt alamıyor.
	 *
	 * Bu bayrak zinciri baştan kesiyor: aynı anda en fazla bir yoklama olur,
	 * biri sürerken gelen tik sessizce atlanır. Yoklamanın amacı zaten
	 * "arada bir tazele"; bir turu atlamak hiçbir şey kaybettirmiyor.
	 */
	let loginStatePending = false;

	async function refreshLoginState() {
		if (loginStatePending) return;
		loginStatePending = true;
		try {
			loggedIn = (await previewLoginState()).loggedIn;
		} catch {
			// Önizleme henüz kurulmadıysa ya da çerez okunamadıysa durumu
			// değiştirmiyoruz; bu bir hata değil, "henüz bilmiyoruz".
		} finally {
			loginStatePending = false;
		}
	}

	/**
	 * Oturum durumunu yalnızca GÖRÜNDÜĞÜ yerlerde yokluyoruz.
	 *
	 * Hesap kutusu ana ekranda ve ayarlarda; editördeyken ekranda karşılığı
	 * yok. Kullanıcı zaten girişi editördeki önizlemede yapıyor, oradan
	 * çıkarken bu yoklama kendiliğinden tetikleniyor.
	 */
	$: watchLoginState(view);

	// Editöre her girişte canlı token'ları hemen tazele (sitenin mevsimi ya da
	// sayfası bu arada değişmiş olabilir). Bağımlılık yalnızca `view`.
	$: if (view === "editor") {
		refreshLiveTheme();
	}

	function watchLoginState(current: NavId) {
		if (loginTimer) {
			clearInterval(loginTimer);
			loginTimer = null;
		}
		if (current === "editor") return;

		refreshLoginState();
		// Kullanıcı önizlemeyi başka bir sekmede açık bırakıp giriş yapmış
		// olabilir; birkaç saniyede bir tazelemek yeterli, sürekli yoklama
		// gereksiz IPC trafiği olurdu.
		loginTimer = setInterval(refreshLoginState, 3000);
	}

	/**
	 * Ana ekrandaki "Hesap" düğmesi.
	 *
	 * Önceden editörü açıp önizlemeyi openani.me'nin gerçek `/settings`
	 * sayfasına yönlendiriyordu. Artık editöre hiç girmiyor: doğrudan
	 * uygulamanın kendi native ayarlar sayfasına gidiyor — orada hesap
	 * bilgileri zaten uygulamanın kendi kartında gösteriliyor (bkz.
	 * `AccountCard.svelte`).
	 */
	function openAccountSettings() {
		navigate("settings");
	}

	async function openProjectsFolder() {
		try {
			if (projectsPath) await openPath(projectsPath);
		} catch (e) {
			error = String(e);
		}
	}

	// --- Önizlemenin görünürlüğü --------------------------------------------
	//
	// Native child webview HER ZAMAN host sayfanın içeriğinin üstüne çiziliyor,
	// dolayısıyla ana ekranda onu bir HTML katmanıyla örtmek imkânsız —
	// gerçekten gizlemek gerekiyor.
	//
	// Aynı sebep bir hataya yol açıyordu: `ContentDialog` pencerede ORTALANIYOR,
	// yani editördeyken tam olarak önizlemenin durduğu alana düşüyor ve
	// webview'in altında kalıp GÖRÜNMÜYORDU. Kullanıcı "Ana ekran"a tıkladığında
	// onay diyaloğu açılıyor ama ekranda hiçbir şey belirmiyor, uygulama
	// kilitlenmiş gibi hissettiriyordu. z-index'in bu soruna çaresi yok:
	// webview host sayfanın DOM'unda değil.
	//
	// Çözüm, diyalog açıkken önizlemeyi geçici olarak gizlemek. Zaten var olan
	// görünürlük yolunu kullanıyoruz; yeni bir mekanizma eklenmiyor.
	// Önizleme `add_child` ile eklenmiş NATİF bir webview ve her zaman host
	// sayfanın İÇERİĞİNİN ÜSTÜNE çiziliyor (bkz. `preview.rs`) — z-index onu
	// etkilemiyor. Bu yüzden ekranı kaplayan her diyalog burada listelenmek
	// zorunda; listelenmezse diyalog açılır ama önizlemenin altında kalır.
	$: modalOpen =
		confirmLeave ||
		namingOpen ||
		confirmResetAll ||
		aboutDialogOpen ||
		updateDialogOpen ||
		loginDialogOpen ||
		starterOpen ||
		githubImportOpen ||
		packageImportOpen ||
		exportOpen ||
		auditOpen ||
		accountMenuOpen;
	$: syncPreviewVisibility(view, modalOpen);

	/**
	 * En son istenen görünürlük çağrısının kimliği.
	 *
	 * `syncPreviewVisibility` async ve reaktif ifadeden tetikleniyor, yani iki
	 * çağrı üst üste binebiliyor (ör. diyalog kapanırken aynı anda görünüm
	 * değişmesi). Sıra korunmazsa ESKİ bir çağrının `syncBounds`'u yeni
	 * duruma göre yanlış bir dikdörtgen yazabiliyor. Önizleme native bir child
	 * webview ve her zaman host içeriğinin üstüne çiziliyor; yanlış yerde
	 * bırakılan bir webview arayüzü kapatıp tıklamaları yutar, yani ekranda
	 * "donma" olarak görünür.
	 */
	let visibilitySeq = 0;

	async function syncPreviewVisibility(current: NavId, blocked: boolean) {
		const seq = ++visibilitySeq;
		const shouldShow = current === "editor" && !blocked;
		try {
			await setPreviewVisible(shouldShow);
			// Bu çağrı beklerken daha yenisi başladıysa son sözü o söylesin.
			if (seq !== visibilitySeq) return;
			if (shouldShow) {
				await tick();
				if (seq !== visibilitySeq) return;
				syncBounds();
			}
		} catch (e) {
			if (seq !== visibilitySeq) return;
			error = String(e);
		}
	}

	// Editör görünümü kurulup `previewSlot` DOM'a girdiğinde ölçümü başlat,
	// çıktığında bırak. Slot yalnızca Editör'deyken var olduğu için bileşenin
	// yaşam döngüsüne değil elemanın varlığına bağlanıyor.
	let slotObserver: ResizeObserver | null = null;

	$: if (previewSlot && !slotObserver) {
		slotObserver = new ResizeObserver(syncBounds);
		slotObserver.observe(previewSlot);
		syncBounds();
	} else if (!previewSlot && slotObserver) {
		slotObserver.disconnect();
		slotObserver = null;
	}

	// Ayarlar her değiştiğinde diske yaz ve arayüz temasını uygula.
	//
	// Tetikleyici `settings`'in YENİDEN ATANMASI; alan mutasyonu değil. Ayarlar
	// sayfası zaten her değişimde `change` olayını yollayıp aşağıdaki
	// işleyicide nesneyi yeniden atıyor; dolayısıyla buraya derin bir
	// karşılaştırma (ör. `JSON.stringify`) koymanın bir etkisi olmaz.
	$: if (settings) {
		saveSettings(settings);
	}
	$: if (settings?.appTheme) {
		applyAppTheme(settings.appTheme);
	}
	$: if (settings?.newYearTheme) {
		newYearThemeActive = applyNewYearTheme(settings.newYearTheme);
	}

	// --- Discord Rich Presence ---------------------------------------------
	//
	// Kapsam kararı BURADA veriliyor, Rust'ta değil: "sadece düzenlerken"
	// seçeneği `view`'a bakıyor ve `view` zaten burada yaşıyor. Rust tarafına
	// taşımak, arayüz durumunun ikinci bir kopyasını oradaki duruma da
	// yansıtmayı gerektirirdi.
	$: presenceVisible =
		settings.discordRpc &&
		(settings.discordRpcScope === "always" || view === "editor");

	// İki ayrı reaktif ifade, çünkü tetikleyicileri farklı: birincisi yalnızca
	// görünürlük değiştiğinde, ikincisi kullanıcı uygulamada gezindikçe
	// çalışıyor. Tek ifadede birleştirilseydi her sekme değişimi
	// `discord_set_enabled`'ı da gereksiz yere çağırırdı.
	$: setPresenceEnabled(presenceVisible);

	// `projectName` editörde açık olan temanın adı; diğer görünümlerde
	// Discord'a gönderilmiyor (bkz. `discord.rs` -> `describe`), ama burada
	// filtrelemeye gerek yok — Rust tarafı görünüme göre zaten yok sayıyor.
	$: if (presenceVisible) {
		updatePresence(view, projectName, editMode, settings.discordRpcThemeName);
	}

	onMount(() => {
		// Ayarlar bildirimde yüklendi (yukarı bkz.); burada yalnızca onlara
		// bağlı açılış durumu kuruluyor.
		applyAppTheme(settings.appTheme);
		viewport = settings.defaultViewport;
		currentPath = settings.defaultPreviewPath;

		refreshProjects();
		getVersion()
			.then((v) => (appVersion = `v${v}`))
			.catch(() => {});
		invoke<string>("projects_dir_path")
			.then((path) => (projectsPath = path))
			.catch(() => {});
		checkForUpdatesOnStartup();

		window.addEventListener("resize", syncBounds);

		// --- Sahipsiz hataları görünür kıl ---------------------------------
		//
		// Uygulamada `console` çağrısı ve global hata yakalayıcısı yoktu; bir
		// `await` zinciri sessizce reddettiğinde ekranda hiçbir iz kalmıyor,
		// yalnızca "bir şey olmuyor" görünüyordu. Bildirilen "giriş sonrası
		// arayüz kullanılamıyor" hatası tam olarak böyle bir sessiz arızayla
		// örtüşüyor; nedenini ayırt edebilmek için önce onu GÖRMEK gerekiyor.
		//
		// Var olan hata kanalına bağlanıyor (`error` -> `StatusBar`), yeni bir
		// mekanizma kurulmuyor. Olay `preventDefault` edilmiyor — geliştirici
		// araçları açıksa oradaki kayıt da yerinde kalsın.
		const describe = (detail: unknown): string => {
			if (detail instanceof Error) return detail.message || detail.name;
			if (typeof detail === "string") return detail;
			// `JSON.stringify` döngüsel bir nesnede throw ediyor. Hata
			// yakalayıcısının kendisinin patlaması, yakalamaya çalıştığı
			// sessizliği daha da beter yapardı.
			try {
				return JSON.stringify(detail) ?? String(detail);
			} catch {
				return String(detail);
			}
		};

		const reportUnhandled = (source: string, detail: unknown) => {
			// Var olan bir hata mesajının üstüne yazmıyoruz: ilk hata genelde
			// asıl olan, sonrakiler onun sonucu oluyor.
			if (!error) error = `${source}: ${describe(detail)}`;
		};

		const onRejection = (e: PromiseRejectionEvent) =>
			reportUnhandled("Yakalanmamış hata", e.reason);
		const onWindowError = (e: ErrorEvent) => reportUnhandled("Betik hatası", e.message);

		window.addEventListener("unhandledrejection", onRejection);
		window.addEventListener("error", onWindowError);

		const removeEasterEgg = installEasterEgg();
		push();

		// Canlı site token'ları: açılışta bir kez hemen, sonra editördeyken
		// (ya da henüz ilk anlık görüntü gelmediyse) düzenli aralıklarla.
		// Preview gizliyken de yüklenmeye devam ettiği için ana ekranda da
		// hazır olur; site mevsim değiştirdiğinde panel kendiliğinden takip eder.
		refreshLiveTheme();
		livePollTimer = setInterval(() => {
			if (view === "editor" || !liveSite) refreshLiveTheme();
		}, 2000);

		snowPoller = new SnowWeatherPoller((state) => {
			snowWeather = state;
		});
		snowPoller.setLocation(activeSnowLocation);
		const seasonTimer = setInterval(() => {
			const next = isWinterSeason();
			if (next !== winterSeason) winterSeason = next;
		}, WINTER_SEASON_CHECK_MS);

		return () => {
			slotObserver?.disconnect();
			if (loginTimer) clearInterval(loginTimer);
			if (livePollTimer) clearInterval(livePollTimer);
			clearInterval(seasonTimer);
			snowPoller?.destroy();
			snowPoller = null;
			window.removeEventListener("resize", syncBounds);
			window.removeEventListener("unhandledrejection", onRejection);
			window.removeEventListener("error", onWindowError);
			removeEasterEgg();
		};
	});
</script>

<svelte:window on:keydown={onGlobalKeydown} on:pointerup={sealHistoryCoalesce} />

<div class="app">
	{#if winterSeason}
		<Snowfall intensity={snowIntensity} ambient={snowAmbient} />
	{/if}
	{#if dev && snowFeatureActive}
		<div class="dev-snow-panel">
			<TextBlock variant="bodyStrong">Kar yoğunluğu (geliştirme)</TextBlock>
			<!-- svelte-ignore a11y-label-has-associated-control -->
			<label class="dev-snow-toggle">
				<input type="checkbox" bind:checked={devSnowManual} />
				<span>Elle ayarla (ortam karını kapatır)</span>
			</label>
			<Slider
				bind:value={devSnowIntensity}
				min={0}
				max={1}
				step={0.01}
				tooltip={false}
				disabled={!devSnowManual}
			/>
			<TextBlock variant="caption" class="text-secondary">
				%{Math.round(devSnowIntensity * 100)} · {Math.round(devSnowIntensity * SNOW_MAX_FLAKES)} / {SNOW_MAX_FLAKES} tanecik
			</TextBlock>
		</div>
	{/if}
	<TitleBar
		onBack={view === "editor" ? backToHome : null}
		{loggedIn}
		account={accountInfo}
		{accountLoading}
		{accountError}
		loggingOut={accountLoggingOut}
		onLogin={openLoginDialog}
		onOpenAccount={openAccountSettings}
		onRefreshAccount={() => refreshAccountInfo(false)}
		onLogout={handleHeaderLogout}
		bind:menuOpen={accountMenuOpen}
	/>

	<div class="body">
		<NavRail
			current={view}
			aboutOpen={aboutDialogOpen}
			onNavigate={navigate}
			onOpenAbout={() => (aboutDialogOpen = true)}
			onImportGithub={() => runWithUnsavedGuard(() => (githubImportOpen = true))}
			onOpenCss={() => runWithUnsavedGuard(openFileFromHome)}
			onImportPackage={() => runWithUnsavedGuard(() => (packageImportOpen = true))}
		/>

		<div class="view">
		{#if view === "home"}
			<Launcher
				{projects}
				onOpen={openProject}
				onCreate={createProject}
				onExportPackage={handleExportPackage}
				onRename={handleRename}
				onDelete={handleDelete}
				onSetCover={handleSetCover}
				onRemoveCover={handleRemoveCover}
				onExportCss={handleExportCss}
			/>
		{:else if view === "settings"}
			<AppSettings
				bind:settings
				on:change={() => {
					settings = { ...settings };
					saveSettings(settings);
					if (settings.appTheme) applyAppTheme(settings.appTheme);
				}}
				projectCount={projects.length}
				{projectsPath}
				{appVersion}
				onOpenProjectsFolder={openProjectsFolder}
				onLogin={openLoginDialog}
				{onLoggedOut}
				{loggedIn}
				themeMode={doc.mode}
				onThemeModeChange={setMode}
				onCheckForUpdates={() => runUpdateCheck(true)}
				{updateCheckStatus}
				{updateCheckError}
				{updateChannelLabel}
				{onChannelChange}
				{snowWeather}
				{snowFeatureActive}
				onSnowLocationChange={handleSnowLocationChange}
			/>
		{:else}
			<!-- Editör: sol panel başlık + sekmeler sabit, içerik kendi içinde kayar. -->
			<div class="shell" style="grid-template-columns: {panelWidth}px 6px 1fr">
	<div class="panel" use:unclip>
		<div class="panel-top">
			<header class="editor-head">
				<div class="project-row">
					<div class="project-title-wrap">
						{#if editingTitle}
							<input
								class="title-input"
								bind:this={titleInput}
								bind:value={titleDraft}
								spellcheck="false"
								autocomplete="off"
								aria-label="Proje adı"
								on:blur={commitTitleEdit}
								on:keydown={onTitleKeydown}
							/>
						{:else}
							<button
								type="button"
								class="title-button"
								title="Proje adını düzenle"
								on:click={startTitleEdit}
							>
								<span class="project-name">{projectName}</span>
								<Icon name="rename" size={14} />
							</button>
						{/if}
						<div class="save-state" class:dirty={dirty || !projectId}>
							<span class="state-dot" aria-hidden="true"></span>
							<span>{saveStateLabel}</span>
						</div>
					</div>

					<div class="head-actions">
						<Tooltip
							text={historyState.undoLabel
								? `Geri al: ${historyState.undoLabel}`
								: "Geri al (Ctrl+Z)"}
						>
							<IconButton
								aria-label="Geri al"
								disabled={!historyState.canUndo}
								on:click={() => doUndo()}
							>
								<Icon name="undo" size={16} />
							</IconButton>
						</Tooltip>
						<Tooltip
							text={historyState.redoLabel
								? `Yinele: ${historyState.redoLabel}`
								: "Yinele (Ctrl+Shift+Z)"}
						>
							<IconButton
								aria-label="Yinele"
								disabled={!historyState.canRedo}
								on:click={() => doRedo()}
							>
								<Icon name="redo" size={16} />
							</IconButton>
						</Tooltip>

						<Button
							variant={dirty || !projectId ? "accent" : "standard"}
							on:click={saveCurrentProject}
						>
							<Icon name="save" size={14} /><span class="gap">Kaydet</span>
						</Button>

						<MenuFlyout placement="bottom" alignment="end" closeOnSelect>
							<Tooltip text="Diğer proje işlemleri">
								<IconButton aria-label="Diğer proje işlemleri">
									<Icon name="more" size={16} />
								</IconButton>
							</Tooltip>
							<svelte:fragment slot="flyout">
								<MenuFlyoutItem on:click={() => askName()}>
									Farklı adla kaydet…
								</MenuFlyoutItem>
								<MenuFlyoutItem on:click={saveCssExport}>
									CSS olarak kaydet…
								</MenuFlyoutItem>
								<MenuFlyoutDivider />
								<MenuFlyoutItem on:click={openExportDialog}>
									Tema paketi olarak dışa aktar…
								</MenuFlyoutItem>
								<MenuFlyoutItem on:click={() => (packageImportOpen = true)}>
									Tema paketi içe aktar…
								</MenuFlyoutItem>
								<MenuFlyoutItem on:click={() => (auditOpen = true)}>
									Erişilebilirlik ve CSS denetimi…
								</MenuFlyoutItem>
								<MenuFlyoutDivider />
								<MenuFlyoutItem on:click={() => navigate("home")}>
									Ana ekrana dön
								</MenuFlyoutItem>
								<MenuFlyoutDivider />
								<MenuFlyoutItem
									class="menu-danger"
									style="color: var(--fds-system-critical);"
									on:click={() => (confirmResetAll = true)}
								>
									Tümünü sıfırla
								</MenuFlyoutItem>
							</svelte:fragment>
						</MenuFlyout>
					</div>
				</div>

				{#if projectSource}
					<Tooltip text={projectSource}>
						<div class="source-line">
							<Icon name="github" size={12} />
							<span>GitHub'dan içe aktarıldı</span>
						</div>
					</Tooltip>
				{/if}
			</header>

			<div class="editor-tabs" role="tablist" aria-label="Editör sekmeleri">
				<button
					type="button"
					role="tab"
					aria-selected={editorTab === "basic"}
					class="editor-tab"
					class:active={editorTab === "basic"}
					on:click={() => (editorTab = "basic")}
				>
					Hızlı
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={editorTab === "all"}
					class="editor-tab"
					class:active={editorTab === "all"}
					on:click={() => (editorTab = "all")}
				>
					Gelişmiş
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={editorTab === "code"}
					class="editor-tab"
					class:active={editorTab === "code"}
					on:click={() => (editorTab = "code")}
				>
					CSS
				</button>
			</div>

			{#if editorTab === "all"}
				<div class="section-search">
					<span class="search-icon"><Icon name="search" size={15} /></span>
					<input
						type="search"
						placeholder="Bölüm ara…"
						aria-label="Bölüm ara"
						bind:value={sectionQuery}
						spellcheck="false"
						autocomplete="off"
					/>
					{#if sectionQuery}
						<button
							type="button"
							class="search-clear"
							aria-label="Aramayı temizle"
							on:click={() => (sectionQuery = "")}
						>
							<Icon name="close" size={12} />
						</button>
					{/if}
				</div>
			{/if}
		</div>

		<div class="panel-scroll">
		{#if error}
			<StatusBar severity="critical" title="Hata" message={error} closable={false} />
		{/if}

		{#if projectStatus}
			<StatusBar severity="success" title="" message={projectStatus} closable={true} />
		{/if}

		{#if editorTab !== "code"}
			<div class="sections">
				<!--
					Bölümlerin sırası ve grup başlıkları `AdvancedSections`'ta;
					bu dosyanın kendi bölümleri oraya yuvalardan giriyor. Tek bir
					`AdvancedSections` örneği var ve olmak zorunda: bileşen, kapalı
					bölümlerin varsayılanlarını tazeleyen reaktif ifadeler taşıyor
					ve iki örnek aynı `adv`ye yazsaydı birbirlerini tetikleyip
					döngüye girerlerdi.
				-->
				<AdvancedSections
					bind:adv
					{pickImage}
					baseline={advBaselineOrSite}
					show={showSection}
					grouped={editorTab === "all" && sectionQuery.trim() === ""}
					onCopyGlassScript={copyGlassScript}
					onSaveGlassScript={saveGlassScript}
					{glassScriptCopied}
					{glassScriptStatus}
				>
					<svelte:fragment slot="accent">
						{#if showSection("accent")}
							<Section
								icon="accent"
								title="Vurgu rengi"
								expanded
								onReset={() => resetSection("accent")}
							>
								<div class="accent-meta">
									<span class="live-badge">
										<span class="live-dot" aria-hidden="true"></span>
										{liveThemeBadge}
									</span>
									{#if accentIsSiteDefault}
										<span class="accent-state">Sitenin güncel değeri</span>
									{:else}
										<button
											type="button"
											class="text-action"
											on:click={() => resetSection("accent")}
										>
											Site değerine dön
										</button>
									{/if}
								</div>

								<div class="ramp-block">
									<div class="ramp-head">
										<TextBlock variant="caption">Accent rampası</TextBlock>
										<TextBlock variant="caption" class="text-tertiary">Açık → Koyu</TextBlock>
									</div>
									<div class="ramp-bar" role="group" aria-label="Accent rampası basamakları">
										{#each accentDisplayRamp as step, i}
											<Tooltip text="--fds-{RAMP_NAMES[i]}: {step}">
												<div
													class="ramp-step"
													role="img"
													aria-label="--fds-{RAMP_NAMES[i]}: {step}"
													style="background: hsl({step})"
												></div>
											</Tooltip>
										{/each}
									</div>
								</div>

								<div class="accent-primary">
									<Flyout bind:open={accentPickerOpen} placement="bottom" alignment="start">
										<Tooltip text="Renk paletini aç">
											<button
												type="button"
												class="accent-well"
												style="background: {accentHex}"
												aria-label="Renk paletini aç"
												aria-expanded={accentPickerOpen}
											></button>
										</Tooltip>
										<svelte:fragment slot="flyout">
											<ColorPicker hex={accentHex} on:change={(e) => onAccentPick(e.detail)} />
										</svelte:fragment>
									</Flyout>

									<div class="hex-field">
										<TextBlock variant="caption">Hex</TextBlock>
										<input
											class="hex-input"
											value={hexDraft}
											spellcheck="false"
											autocomplete="off"
											aria-label="Vurgu rengi hex kodu"
											on:focus={() => (hexEditing = true)}
											on:input={onHexInput}
											on:blur={commitHexInput}
											on:keydown={onHexKeydown}
										/>
									</div>
								</div>

								<div
									class="accent-preview"
									style="--preview-accent: hsl({accentH}, {accentS}%, {accentL}%); --preview-on: {accentOnColor};"
									aria-hidden="true"
								>
									<span class="preview-nav"><span class="preview-bar"></span>Menü</span>
									<span class="preview-button">Kaydet</span>
									<span class="preview-badge">NEXT-GEN</span>
								</div>

								<button
									type="button"
									class="details-toggle"
									aria-expanded={accentAdvanced}
									on:click={() => (accentAdvanced = !accentAdvanced)}
								>
									<span class="details-title">İnce ayar</span>
									<span class="details-summary">{accentFineSummary}</span>
									<Icon name={accentAdvanced ? "chevronUp" : "chevronDown"} size={14} />
								</button>

								{#if accentAdvanced}
									<div class="fine-tune">
										<div class="slider-field">
											<div class="slider-head">
												<TextBlock variant="caption">Ton (H)</TextBlock>
												<span class="slider-value">
													<TextBlock variant="caption">{Math.round(accentH)}°</TextBlock>
												</span>
											</div>
											<Slider
												class="hue-slider"
												bind:value={accentH}
												min={0}
												max={360}
												step={1}
												suffix="°"
												tooltip={false}
												on:input={(e) =>
													updateAccentFromSlider(extractSliderVal(e), accentS, accentL)}
												on:change={(e) =>
													updateAccentFromSlider(extractSliderVal(e), accentS, accentL)}
											/>
										</div>
										<div class="slider-field">
											<div class="slider-head">
												<TextBlock variant="caption">Doygunluk (S)</TextBlock>
												<span class="slider-value">
													<TextBlock variant="caption">{Math.round(accentS)}%</TextBlock>
												</span>
											</div>
											<Slider
												bind:value={accentS}
												min={0}
												max={100}
												step={1}
												suffix="%"
												tooltip={false}
												on:input={(e) =>
													updateAccentFromSlider(accentH, extractSliderVal(e), accentL)}
												on:change={(e) =>
													updateAccentFromSlider(accentH, extractSliderVal(e), accentL)}
											/>
										</div>
										<div class="slider-field">
											<div class="slider-head">
												<TextBlock variant="caption">Işıklılık (L)</TextBlock>
												<span class="slider-value">
													<TextBlock variant="caption">{Math.round(accentL)}%</TextBlock>
												</span>
											</div>
											<Slider
												bind:value={accentL}
												min={0}
												max={100}
												step={1}
												suffix="%"
												tooltip={false}
												on:input={(e) =>
													updateAccentFromSlider(accentH, accentS, extractSliderVal(e))}
												on:change={(e) =>
													updateAccentFromSlider(accentH, accentS, extractSliderVal(e))}
											/>
										</div>

										<div class="rgb-row">
											{#each ["R", "G", "B"] as channel, i}
												<!-- svelte-ignore a11y-label-has-associated-control -->
												<label class="rgb-field">
													<TextBlock variant="caption">{channel}</TextBlock>
													<input
														class="rgb-input"
														type="number"
														min="0"
														max="255"
														step="1"
														value={accentRgb[i]}
														on:change={(e) => onRgbChannelChange(i, e)}
													/>
												</label>
											{/each}
										</div>
									</div>
								{/if}

								<div class="preset-block">
									<TextBlock variant="caption" class="preset-label">Hazır renkler</TextBlock>
									<div class="preset-row">
										{#each accentPresets as preset}
											<button
												type="button"
												class="preset-chip"
												on:click={() => usePreset(preset.hsl)}
											>
												<span
													class="preset-dot"
													style="background: hsl({preset.hsl[0]}, {preset.hsl[1]}%, {preset.hsl[2]}%)"
												></span>
												{preset.name}
											</button>
										{/each}
									</div>
								</div>
							</Section>
						{/if}
					</svelte:fragment>
					<svelte:fragment slot="shape">
						{#if showSection("radius")}
							<Section icon="corner" title="Köşe yumuşaklığı" expanded onReset={() => resetSection("radius")}>
								<ToggleSwitch bind:checked={radiusEnabled}>Yarıçapları özelleştir</ToggleSwitch>
								<!-- svelte-ignore a11y-label-has-associated-control -->
								<label>
									<TextBlock variant="caption">Kontroller — {controlRadius}px</TextBlock>
									<Slider
										bind:value={controlRadius}
										min={0}
										max={16}
										step={1}
										disabled={!radiusEnabled}
										suffix="px"
									/>
								</label>
								<!-- svelte-ignore a11y-label-has-associated-control -->
								<label>
									<TextBlock variant="caption">Katmanlar (flyout, dialog) — {overlayRadius}px</TextBlock>
									<Slider
										bind:value={overlayRadius}
										min={0}
										max={24}
										step={1}
										disabled={!radiusEnabled}
										suffix="px"
									/>
								</label>
							</Section>
						{/if}
						{#if showSection("motion")}
							<Section icon="motion" title="Hareket ve geçişler" expanded onReset={() => resetSection("motion")}>
								<ToggleSwitch bind:checked={motionEnabled}>Geçişleri özelleştir</ToggleSwitch>
								<TextBlock variant="caption">
									Sitenin kendi süre token'ları ölçeklenir; yeni bir animasyon sistemi eklenmez.
								</TextBlock>
								<!-- svelte-ignore a11y-label-has-associated-control -->
								<label>
									<TextBlock variant="caption">
										Hız — {motionScale === 0 ? "anlık" : `${motionScale.toFixed(2)}×`}
									</TextBlock>
									<Slider
										bind:value={motionScale}
										min={0}
										max={3}
										step={0.05}
										disabled={!motionEnabled}
										suffix="×"
									/>
								</label>
								<TextBlock variant="caption">Yumuşatma eğrisi</TextBlock>
								<ComboBox
									items={EASINGS.map((e) => ({ name: e.name, value: e.value }))}
									bind:value={motionEasing}
									disabled={!motionEnabled}
								/>
								<TextBlock variant="caption">
									{#each DURATION_TOKENS as d, i}{i > 0 ? " · " : ""}{d.label}: {Math.round(
											d.base * motionScale
										)}ms{/each}
								</TextBlock>
							</Section>
						{/if}
					</svelte:fragment>
					<svelte:fragment slot="interaction">
						{#if showSection("buttons")}
							<Section icon="button" title="Düğme renkleri" onReset={() => resetSection("buttons")}>
								<ToggleSwitch bind:checked={buttonsEnabled}>Buton renklerini özelleştir</ToggleSwitch>
								{#each BUTTON_TOKENS as spec, i}
									<ColorField
										{spec}
										bind:hex={buttonColors[i].hex}
										bind:alpha={buttonColors[i].alpha}
										disabled={!buttonsEnabled}
									/>
								{/each}
								<div class="field">
									<TextBlock variant="caption">Standart buton metni</TextBlock>
									<TextBox bind:value={buttonTextHex} disabled={!buttonsEnabled} clearButton={false} />
									<TextBlock variant="caption">
										Bunun için sitede ayrı bir token yok; <code>.button</code> kuralı üzerinden ezilir.
									</TextBlock>
								</div>
							</Section>
						{/if}
						{#if showSection("hover")}
							<Section icon="hover" title="Fare üzerindeyken" onReset={() => resetSection("hover")}>
								<ToggleSwitch bind:checked={hoverEnabled}>Etkileşim renklerini özelleştir</ToggleSwitch>
								<TextBlock variant="caption">
									Varsayılanlar sitenin kendi opaklık değerleridir. Siyah/beyaz geçişleri sitenin karanlık
									veya aydınlık modda olmasına göre otomatik seçilir.
								</TextBlock>

								{#each HOVER_TOKENS as spec, i}
									<ColorField
										{spec}
										bind:hex={hoverColors[i].hex}
										bind:alpha={hoverColors[i].alpha}
										disabled={!hoverEnabled}
									/>
								{/each}
							</Section>
						{/if}
					</svelte:fragment>
					<svelte:fragment slot="raw">
						{#if showSection("raw")}
							<Section icon="code" title="Ham CSS" onReset={() => resetSection("raw")}>
								<StatusBar
									severity="caution"
									title="Dikkat"
									message="Buraya yazdığınız CSS resmi tema token'ları dışına çıkar; site güncellemelerinde bozulabilir."
									closable={false}
								/>
								<TextArea bind:value={doc.rawCss} placeholder="body &lbrace; letter-spacing: .2px; &rbrace;" />
							</Section>
						{/if}
					</svelte:fragment>
				</AdvancedSections>

				{#if editorTab === "basic"}
					<TextBlock variant="caption" class="text-secondary">
						En sık kullanılan ayarlar. Diğer her şey için “Gelişmiş” sekmesine geçin.
					</TextBlock>
				{:else if editorTab === "all" && !hasVisibleSection}
					<div class="empty-search">
						<TextBlock variant="bodyStrong">Bölüm bulunamadı</TextBlock>
						<TextBlock variant="caption" class="text-secondary">
							“{sectionQuery}” ile eşleşen bir ayar yok.
						</TextBlock>
						<Button on:click={() => (sectionQuery = "")}>Aramayı temizle</Button>
					</div>
				{/if}
			</div>

		{:else}
			<div class="sections code-sections">
				<div class="code-card">
					<div class="row-between">
						<div class="code-title">
							<TextBlock variant="bodyStrong">
								{externalPath ? "Harici dosya" : "CSS"}{externalDirty ? " •" : ""}
							</TextBlock>
							<TextBlock variant="caption" class="text-secondary">
								{cssText.length} karakter
							</TextBlock>
						</div>
						<div class="code-actions">
							<Button on:click={openExternal}>
								<Icon name="open" size={14} /><span class="gap">Dosya aç…</span>
							</Button>
							<MenuFlyout placement="bottom" alignment="end" closeOnSelect>
								<Tooltip text="Dosya işlemleri">
									<IconButton aria-label="Dosya işlemleri">
										<Icon name="more" size={16} />
									</IconButton>
								</Tooltip>
								<svelte:fragment slot="flyout">
									<MenuFlyoutItem on:click={() => saveExternal(true)}>
										Farklı kaydet…
									</MenuFlyoutItem>
									{#if externalPath}
										<MenuFlyoutItem on:click={closeExternal}>
											Dosyayı bırak
										</MenuFlyoutItem>
									{/if}
								</svelte:fragment>
							</MenuFlyout>
						</div>
					</div>

					{#if externalPath}
						<Tooltip text={externalPath}>
							<div class="code-file">
								<Icon name="file" size={12} />
								<span>{externalPath.split(/[\\/]/).pop()}</span>
							</div>
						</Tooltip>
					{/if}

					<div class="code-toolbar">
						<Button
							variant={externalDirty ? "accent" : "standard"}
							on:click={() => saveExternal(false)}
						>
							<Icon name="save" size={14} /><span class="gap">
								{externalPath ? "Dosyaya kaydet" : "CSS olarak kaydet…"}
							</span>
						</Button>
						<Button on:click={loadStarter}>
							<Icon name="code" size={14} /><span class="gap">Şablon ekle</span>
						</Button>
						<Button variant="hyperlink" on:click={copyCss}>
							{copied ? "Kopyalandı ✓" : "Panoya kopyala"}
						</Button>
					</div>
				</div>

				{#if fileStatus}
					<StatusBar severity="success" title="" message={fileStatus} closable={false} />
				{/if}

				<TextBlock variant="caption">
					Ctrl+Boşluk ile tamamlama. İki tire yazınca tema token'ları, nokta ve diyez yazınca
					sitenin gerçek class/id'leri listelenir.
				</TextBlock>
				<CssEditor value={cssText} on:change={onCodeChange} />
				<StatusBar
					severity="information"
					title="İki yönlü senkron"
					message="İşaretli blok içindeki değerleri elle değiştirirseniz soldaki kontroller de güncellenir. Altı accent basamağı --fds-accent-base'ten türetildiği için elle düzenlenirse yeniden üretilir. Harici dosya modunda da aynı senkron çalışır."
					closable={false}
				/>
			</div>
		{/if}

		<div class="sections">
			<Section icon="page" title="Önizleme sayfası">
				<ComboBox items={routeItems} bind:value={currentPath} on:select={onRouteSelect} />
				<div class="row">
					<TextBox bind:value={customPath} placeholder={PARAM_ROUTES[0]} clearButton={false} />
					<Button on:click={() => go(customPath)}>Git</Button>
				</div>
				<TextBlock variant="caption">
					Parametreli sayfalar için: {PARAM_ROUTES.join("  ·  ")}
				</TextBlock>

				<Tooltip
					text="Önizlemedeki çerezleri (oturum dâhil) ve site verilerini (localStorage, önbellek) siler, sayfayı baştan yükler. Temanız etkilenmez."
				>
					<Button on:click={clearPreviewData} disabled={clearingPreviewData}>
						<Icon name="reset" size={14} /><span class="gap">
							{clearingPreviewData ? "Temizleniyor…" : "Çerezleri ve verileri sıfırla"}
						</span>
					</Button>
				</Tooltip>
				{#if previewClearedStatus}
					<TextBlock variant="caption" class="text-secondary">{previewClearedStatus}</TextBlock>
				{/if}
			</Section>
		</div>
		</div>
	</div>

	<!-- svelte-ignore a11y-no-static-element-interactions -->
	<div
		class="panel-resize-handle"
		class:dragging={panelResizing}
		role="separator"
		aria-orientation="vertical"
		aria-label="Paneli yeniden boyutlandır"
		on:pointerdown={startPanelResize}
		on:dblclick={resetPanelWidth}
	></div>

	<div class="preview-area">
		<!--
			Görünüm seçici: ayrı bir liste öğesi değil, önizlemenin üstünde duran
			floating bir kontrol. Sağ üst köşede, segmented control.
		-->
		<div class="viewport-bar">
			<div class="viewport-pill">
				<SegmentedControl bind:value={doc.mode}>
					<SegmentedControlButton value="system" on:click={() => setMode("system")}>
						Sistem
					</SegmentedControlButton>
					<SegmentedControlButton value="light" on:click={() => setMode("light")}>
						Açık
					</SegmentedControlButton>
					<SegmentedControlButton value="dark" on:click={() => setMode("dark")}>
						Koyu
					</SegmentedControlButton>
				</SegmentedControl>
			</div>

			<!--
				Sağ grup. `.viewport-bar` iki çocuğu `space-between` ile iki uca
				yaslıyor; yenileme düğmesi üçüncü bir KARDEŞ olarak eklenseydi üçü
				de eşit aralıkla dağılıp mod hapını ortadan kaydırırdı. Bu yüzden
				düğme ile görünüm seçici tek bir sarmalayıcıda duruyor — şerit
				yine iki çocuk görüyor.
			-->
			<div class="viewport-group">
				<div class="viewport-pill">
					<Tooltip text="Önizlemedeki sayfayı yeniden yükle">
						<IconButton
							aria-label="Önizlemeyi yenile"
							on:click={refreshPreview}
							disabled={reloadingPreview}
						>
							<Icon name="refresh" size={16} />
						</IconButton>
					</Tooltip>
				</div>

				<div class="viewport-pill">
					<SegmentedControl bind:value={viewport}>
						{#each VIEWPORTS as vp}
							<SegmentedControlButton value={vp.id} on:click={() => (viewport = vp.id)}>
								{vp.name}
							</SegmentedControlButton>
						{/each}
					</SegmentedControl>
				</div>
			</div>
		</div>

		<!-- Önizleme webview'i bu boşluğun üstüne native olarak oturur. -->
		<div class="preview-slot" bind:this={previewSlot}></div>
	</div>
			</div>
		{/if}
		</div>
	</div>
</div>

<!-- --- Proje adı ------------------------------------------------------- -->
<!-- --- Editöre başlama seçicisi ----------------------------------------- -->
<ContentDialog
	bind:open={starterOpen}
	title={pickingExisting ? "Hangi tema?" : "Ne yapmak istersiniz?"}
	size="standard"
>
	<div class="starter">
		{#if !pickingExisting}
			<TextBlock variant="caption" class="text-secondary">
				Devam etmek için bir tema gerekiyor. Nasıl başlamak istersiniz?
			</TextBlock>

			<Button variant="accent" on:click={startNew}>
				<Icon name="add" size={16} /><span class="gap">Yeni tema oluştur</span>
			</Button>
			<Button on:click={startFromGithub}>
				<Icon name="github" size={16} /><span class="gap">GitHub'dan içe aktar</span>
			</Button>
			<Button on:click={startFromFile}>
				<Icon name="open" size={16} /><span class="gap">CSS dosyası aç…</span>
			</Button>
			<Button on:click={startFromPackage}>
				<Icon name="box" size={16} /><span class="gap">Tema paketi içe aktar…</span>
			</Button>

			{#if projects.length}
				<Button on:click={() => (pickingExisting = true)}>
					<Icon name="navEditor" size={16} /><span class="gap"
						>Mevcut bir temayı düzenle ({projects.length})</span
					>
				</Button>
			{/if}
		{:else}
			<!-- Ana ekrandaki kart ızgarasının küçültülmüş hâli değil, tek sütunlu
			     bir liste: bu diyalog dar (size="standard") ve kartların önizleme
			     şeridi burada yer kaplayan, katkısı düşük bir ayrıntı olurdu. -->
			<div class="starter-projects">
				{#each projects as project (project.id)}
					<button
						type="button"
						class="starter-project"
						on:click={() => startFromExisting(project.id)}
					>
						<TextBlock variant="bodyStrong">{project.name}</TextBlock>
						<TextBlock variant="caption" class="text-secondary">
							Oluşturma: {formatCreated(project.createdAt)} · En son güncelleme: {formatUpdated(
								project.updatedAt
							)}
						</TextBlock>
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<svelte:fragment slot="footer">
		{#if pickingExisting}
			<Button on:click={() => (pickingExisting = false)}>Geri</Button>
		{/if}
		<Button on:click={() => (starterOpen = false)}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<GithubImportDialog bind:open={githubImportOpen} onImport={handleImport} />

<ThemeExportDialog
	bind:open={exportOpen}
	name={exportName}
	doc={exportDoc}
	ui={exportUi}
	css={exportCss}
	cover={exportCover}
	source={exportSource}
	createdAt={exportCreatedAt}
	updatedAt={exportUpdatedAt}
/>

<ThemeImportDialog bind:open={packageImportOpen} onImport={handleImportPackage} />

<ThemeAuditDialog
	bind:open={auditOpen}
	tokens={auditTokens}
	cssText={cssText}
	onApplyFix={applyAuditFix}
/>

<ContentDialog bind:open={namingOpen} title="Projeyi kaydet" size="standard">
	<!-- svelte-ignore a11y-label-has-associated-control -->
	<label>
		<TextBlock variant="caption">Proje adı</TextBlock>
		<TextBox
			bind:value={nameValue}
			clearButton={false}
			on:keydown={(e) => isEnter(e) && confirmName()}
		/>
	</label>
	<TextBlock variant="caption">
		Kontrol değerleri, ham CSS ve varsa logo/maskot görselleri tek bir dosyada saklanır.
	</TextBlock>

	<svelte:fragment slot="footer">
		<Button variant="accent" disabled={!nameValue.trim()} on:click={confirmName}>Kaydet</Button>
		<Button
			on:click={() => {
				namingOpen = false;
				// `askName` bir yolculuk sırasında (ör. "Ana ekran"a dönerken) adı
				// sormak için açılmış olabilir — o zaman `afterSave` bekleyen
				// navigasyonu taşır. Yalnızca diyaloğu kapatıp kullanıcıyı editörde
				// TAKILI bırakmak yerine (autoSaveOnLeave açıkken tekrar "Ana
				// ekran"a basınca aynı diyalog sonsuza dek yeniden açılırdı), o
				// navigasyonu kaydetmeden çalıştırıyoruz: "Vazgeç" gerçekten
				// vazgeçsin.
				const next = afterSave;
				afterSave = null;
				next?.();
			}}
		>
			Vazgeç
		</Button>
	</svelte:fragment>
</ContentDialog>

<!-- --- Kaydedilmemiş değişikliklerle ayrılma ---------------------------- -->
<ContentDialog bind:open={confirmLeave} title="Kaydedilmemiş değişiklikler var" size="standard">
	<TextBlock>
		<strong>{projectName}</strong> üzerinde kaydedilmemiş değişiklikler var. Ne yapmak
		istersiniz?
	</TextBlock>
	<TextBlock variant="caption">
		"Ana ekrana dönerken otomatik kaydet" ayarını açarsanız bu soru bir daha sorulmaz.
	</TextBlock>

	<svelte:fragment slot="footer">
		<Button variant="accent" on:click={saveAndLeave}>
			<Icon name="save" size={14} /><span class="gap">Kaydet ve çık</span>
		</Button>
		<Button on:click={leaveWithoutSaving}>Kaydetmeden çık</Button>
		<Button on:click={() => (confirmLeave = false)}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<ContentDialog bind:open={confirmResetAll} title="Tüm tema sıfırlansın mı?" size="standard">
	<TextBlock>
		Vurgu rengi, köşe yuvarlaklığı, renkler, animasyonlar, logo, maskot, arkaplan
		görseli ve ham CSS dahil <strong>bütün ayarlar</strong> sitenin orijinal
		varsayılanlarına döner. Bu işlem geri alınamaz.
	</TextBlock>
	{#if externalPath}
		<StatusBar
			severity="caution"
			title="Harici dosya açık"
			message="Dosya diskte değişmez; sıfırlanmış tema ancak Kaydet'e bastığınızda yazılır."
			closable={false}
		/>
	{/if}

	<svelte:fragment slot="footer">
		<Button variant="accent" on:click={resetAll}>
			<Icon name="resetAll" size={14} /><span class="gap">Evet, tümünü sıfırla</span>
		</Button>
		<Button on:click={() => (confirmResetAll = false)}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<AboutDialog open={aboutDialogOpen} {appVersion} onClose={() => (aboutDialogOpen = false)} />

<UpdateDialog
	open={updateDialogOpen}
	update={updateAvailable}
	{appVersion}
	onClose={() => (updateDialogOpen = false)}
	onSkip={skipUpdate}
/>

<LoginDialog
	open={loginDialogOpen}
	onClose={() => (loginDialogOpen = false)}
	onSuccess={onLoginSuccess}
	onOpenSite={openSiteForAuth}
/>

<style>
	/* Kısıt gereği burada GÖRSEL karar yok — yalnızca yerleşim iskeleti ve
	   tutarlı boşluklandırma. Tüm renk / kenarlık / yarıçap / tipografi
	   değerleri --fds-* token'larından geliyor. */
	/* Üç katmanlı iskelet:
	     .app  — başlık çubuğu + gövde (dikey)
	     .body — gezinme şeridi + görünüm (yatay)
	     .view — o an seçili görünüm (ana ekran / editör / ayarlar)
	   Başlık çubuğu artık ızgara yerine dikey akışın ilk elemanı; şerit her
	   görünümde aynı yerde durduğu için pencere düzeni sabit kalıyor. */
	.app {
		display: flex;
		flex-direction: column;
		height: 100vh;
		overflow: hidden;
	}

	.dev-snow-panel {
		position: fixed;
		right: 16px;
		bottom: 16px;
		z-index: 60;
		width: 240px;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 12px;
		border: 1px solid var(--fds-surface-stroke-default);
		border-radius: var(--fds-overlay-corner-radius, 8px);
		background-color: var(--fds-solid-background-secondary);
		box-shadow: var(--fds-flyout-shadow);
	}

	.dev-snow-toggle {
		display: flex;
		align-items: center;
		gap: 6px;
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-body-font-size);
		color: var(--fds-text-primary);
		cursor: pointer;
	}

	.body {
		flex: 1 1 auto;
		/* Olmazsa içerik uzayınca kendi kaydırması yerine pencereyi taşırıyor. */
		min-height: 0;
		display: flex;
	}

	.view {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	/* Ana ekran ve ayarlar sayfası kalan alanın tamamını kaplasın. */
	.view > :global(*) {
		flex: 1 1 auto;
		min-height: 0;
	}

	/* Editör: panel + önizleme. Mevcut yerleşim korunuyor, yalnızca başlık
	   çubuğu satırı artık burada değil (yukarı, .app'e taşındı). */
	.shell {
		display: grid;
		/* `grid-template-columns` satır içi stille (bkz. yukarısı) `panelWidth`e
		   bağlanıyor; buradaki değer yalnızca stil uygulanmadan önceki karede
		   görünecek geçici bir varsayılan. */
		grid-template-columns: 420px 6px 1fr;
		min-height: 0;
		overflow: hidden;
	}

	/* Panel/önizleme arasındaki sürüklenebilir ayraç. Genişlik `panelWidth`e
	   yazılıyor; webview'in yeniden konumlanması zaten `previewSlot`'u izleyen
	   `ResizeObserver`'dan (syncBounds) kendiliğinden geliyor, burada ekstra
	   bir şey tetiklemeye gerek yok. */
	.panel-resize-handle {
		position: relative;
		cursor: col-resize;
		background-color: var(--fds-divider-stroke-default);
		touch-action: none;
	}

	.panel-resize-handle::after {
		/* Görünen çizgi 1px kalsın ama tıklama/sürükleme hedefi tüm 6px'lik
		   sütunu kaplasın — 1px'e nişan almak zorunda bırakmıyoruz. */
		content: "";
		position: absolute;
		inset: 0 -3px;
	}

	.panel-resize-handle:hover,
	.panel-resize-handle.dragging {
		background-color: var(--fds-accent-default);
	}

	.panel {
		/* Izgara satırı taşmasın diye min-height: 0 şart; başlık ve sekmeler
		   sabit kalır, yalnızca altındaki `.panel-scroll` kendi içinde kayar. */
		min-height: 0;
		overflow: hidden;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		background-color: var(--fds-solid-background-tertiary);
		border-right: 1px solid var(--fds-divider-stroke-default);
	}

	.panel-top {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 14px 16px 12px;
		background-color: var(--fds-solid-background-tertiary);
		border-bottom: 1px solid var(--fds-divider-stroke-default);
	}

	.panel-scroll {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 12px 16px 16px;
		box-sizing: border-box;
		scrollbar-width: thin;
		scrollbar-color: var(--fds-control-strong-fill-default) transparent;
	}

	.panel-scroll::-webkit-scrollbar {
		width: 6px;
	}

	.panel-scroll::-webkit-scrollbar-thumb {
		border-radius: 999px;
		background-color: var(--fds-control-strong-fill-default);
	}

	.panel-scroll::-webkit-scrollbar-track {
		background: transparent;
	}

	/* Hiçbir doğrudan çocuk dikey flex içinde küçülmesin; panel zaten kayıyor. */
	.panel-top,
	.panel-scroll > :global(*),
	.sections > :global(*) {
		flex: 0 0 auto;
	}

	.editor-head {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.project-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.project-title-wrap {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.title-button {
		align-self: flex-start;
		max-width: 100%;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-left: -5px;
		padding: 2px 5px;
		border: 1px solid transparent;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-primary);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.title-button:hover {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.title-button:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.title-button :global(.icon) {
		flex: none;
		color: var(--fds-text-tertiary);
	}

	.project-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: var(--fds-font-family-display);
		font-size: var(--fds-subtitle-font-size);
		font-weight: 600;
		line-height: 1.3;
	}

	.title-input {
		width: 100%;
		box-sizing: border-box;
		margin-left: -6px;
		padding: 2px 6px;
		border: 1px solid var(--fds-accent-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-input-active);
		color: var(--fds-text-primary);
		font-family: var(--fds-font-family-display);
		font-size: var(--fds-subtitle-font-size);
		font-weight: 600;
		line-height: 1.3;
		outline: none;
		box-shadow: 0 0 0 1px var(--fds-accent-default);
	}

	.save-state {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--fds-text-secondary);
		font-size: var(--fds-caption-font-size);
		line-height: 16px;
	}

	.state-dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background-color: var(--fds-system-success);
	}

	.save-state.dirty .state-dot {
		background-color: var(--fds-system-caution);
	}

	.head-actions {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.source-line,
	.code-file {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		color: var(--fds-text-secondary);
		font-size: var(--fds-caption-font-size);
		line-height: 16px;
	}

	.source-line span,
	.code-file span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.editor-tabs {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 3px;
		padding: 3px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: calc(var(--fds-control-corner-radius) + 2px);
		background-color: var(--fds-solid-background-base);
	}

	.editor-tab {
		position: relative;
		padding: 7px 8px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-secondary);
		font: inherit;
		font-size: var(--fds-body-font-size);
		font-weight: 500;
		line-height: 20px;
		cursor: pointer;
		transition:
			background-color var(--fds-control-fast-duration) ease,
			color var(--fds-control-fast-duration) ease;
	}

	.editor-tab:hover {
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-primary);
	}

	.editor-tab:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.editor-tab.active {
		background-color: var(--fds-card-background-default);
		color: var(--fds-text-primary);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
	}

	.editor-tab.active::after {
		content: "";
		position: absolute;
		left: 50%;
		bottom: 2px;
		width: 16px;
		height: 2px;
		margin-left: -8px;
		border-radius: 2px;
		background-color: var(--fds-accent-default);
	}

	.section-search {
		position: relative;
		display: flex;
		align-items: center;
	}

	.section-search input {
		width: 100%;
		box-sizing: border-box;
		height: 34px;
		padding: 6px 32px;
		border: 1px solid var(--fds-control-stroke-default);
		border-bottom-color: var(--fds-control-strong-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-default);
		color: var(--fds-text-primary);
		font: inherit;
		font-size: var(--fds-body-font-size);
		outline: none;
	}

	.section-search input::placeholder {
		color: var(--fds-text-tertiary);
	}

	.section-search input::-webkit-search-cancel-button {
		display: none;
	}

	.section-search input:focus {
		border-color: var(--fds-accent-default);
		box-shadow: 0 0 0 1px var(--fds-accent-default);
	}

	.search-icon {
		position: absolute;
		left: 10px;
		display: inline-flex;
		pointer-events: none;
		color: var(--fds-text-tertiary);
	}

	.search-clear {
		position: absolute;
		right: 5px;
		width: 24px;
		height: 24px;
		display: grid;
		place-items: center;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-secondary);
		cursor: pointer;
	}

	.search-clear:hover {
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-primary);
	}

	/* Sağ sütun: üstte floating görünüm seçici şeridi, altta webview'in
	   oturacağı boşluk. Şerit `auto`, boşluk kalan her şeyi alır. */
	.preview-area {
		display: grid;
		grid-template-rows: auto 1fr;
		min-height: 0;
		min-width: 0;
		background-color: var(--fds-solid-background-base);
	}

	.viewport-bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		/* Şerit sürüklenebilir olmasın diye title bar'dan bağımsız. */
		box-sizing: border-box;
	}

	/* Şeridin sağ ucundaki grup: yenileme düğmesi + görünüm seçici.
	   `gap` şeridin kendi `gap: 8px` değerinin aynısı — yeni bir ölçü
	   uydurulmuyor. */
	.viewport-group {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	/* Yüzen his: kendi zemini, kenarlığı ve gölgesi olan bir hap.
	   Tüm değerler --fds-* token'larından. */
	.viewport-pill {
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-card-background-default);
		border: 1px solid var(--fds-card-stroke-default);
		box-shadow: var(--fds-card-shadow);
		padding: 2px;
	}

	.preview-slot {
		min-height: 0;
	}

	/* Tek bir boşluk ölçeği: bölümler arası 10, bölüm içi alanlar 12. */
	.sections {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.row {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	.row-between {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}

	/* --- Vurgu rengi ------------------------------------------------------- */
	.accent-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 22px;
	}

	.live-badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 8px;
		border-radius: 999px;
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-secondary);
		font-size: var(--fds-caption-font-size);
		line-height: 16px;
	}

	.live-dot {
		flex: none;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background-color: var(--fds-system-success);
	}

	.accent-state {
		color: var(--fds-text-tertiary);
		font-size: var(--fds-caption-font-size);
		line-height: 16px;
	}

	.text-action {
		padding: 2px 4px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-accent-text-primary);
		font: inherit;
		font-size: var(--fds-caption-font-size);
		line-height: 16px;
		cursor: pointer;
	}

	.text-action:hover {
		background-color: var(--fds-subtle-fill-secondary);
		text-decoration: underline;
	}

	.ramp-block {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.ramp-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.ramp-bar {
		display: flex;
		height: 34px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		overflow: hidden;
	}

	/* Tooltip tetikleyicisi kendi başına bir blok; rampa basamaklarının eşit
	   paylaşması için sarmalayıcıyı da flex öğesi yapıyoruz. */
	.ramp-bar :global(.tooltip-trigger) {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		height: 100%;
	}

	.ramp-step {
		flex: 1 1 auto;
		min-width: 0;
		width: 100%;
		height: 100%;
		transition: filter var(--fds-control-fast-duration) ease;
	}

	.ramp-step:hover {
		filter: brightness(1.08);
	}

	.accent-primary {
		display: flex;
		align-items: flex-end;
		gap: 12px;
	}

	.accent-primary :global(.tooltip-trigger) {
		flex: 0 0 auto;
	}

	.accent-well {
		flex: none;
		width: 56px;
		height: 56px;
		padding: 0;
		border: 1px solid var(--fds-control-stroke-default);
		border-radius: calc(var(--fds-control-corner-radius) + 2px);
		cursor: pointer;
		box-shadow:
			inset 0 0 0 1px rgba(255, 255, 255, 0.12),
			0 2px 6px rgba(0, 0, 0, 0.18);
		transition: transform var(--fds-control-fast-duration) ease;
	}

	.accent-well:hover {
		transform: translateY(-1px);
	}

	.accent-well:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.hex-field {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.hex-input {
		width: 100%;
		box-sizing: border-box;
		height: 34px;
		padding: 6px 10px;
		border: 1px solid var(--fds-control-stroke-default);
		border-bottom-color: var(--fds-control-strong-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-default);
		color: var(--fds-text-primary);
		font-family: "Cascadia Mono", "Consolas", monospace;
		font-size: var(--fds-body-font-size);
		letter-spacing: 0.02em;
		outline: none;
	}

	.hex-input:focus {
		border-color: var(--fds-accent-default);
		box-shadow: 0 0 0 1px var(--fds-accent-default);
	}

	.accent-preview {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 12px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-base);
		overflow: hidden;
	}

	.preview-nav {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 8px 5px 3px;
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-primary);
		font-size: var(--fds-caption-font-size);
		line-height: 1;
	}

	.preview-bar {
		width: 3px;
		height: 16px;
		border-radius: 999px;
		background-color: var(--preview-accent);
	}

	.preview-button {
		padding: 6px 10px;
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--preview-accent);
		color: var(--preview-on);
		font-size: var(--fds-caption-font-size);
		font-weight: 600;
		line-height: 1;
	}

	.preview-badge {
		margin-left: auto;
		padding: 4px 7px;
		border-radius: var(--fds-control-corner-radius);
		background: linear-gradient(135deg, hsl(var(--fds-accent-light-1)), var(--preview-accent));
		color: var(--preview-on);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.03em;
		line-height: 1;
		white-space: nowrap;
	}

	.details-toggle {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-primary);
		font: inherit;
		cursor: pointer;
	}

	.details-toggle:hover {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.details-toggle:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.details-title {
		font-size: var(--fds-caption-font-size);
		font-weight: 600;
	}

	.details-summary {
		flex: 1 1 auto;
		text-align: left;
		color: var(--fds-text-tertiary);
		font-size: var(--fds-caption-font-size);
		font-variant-numeric: tabular-nums;
	}

	.details-toggle :global(.icon) {
		color: var(--fds-text-tertiary);
	}

	.fine-tune {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 10px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-subtle-fill-transparent);
	}

	.slider-field {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.slider-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.slider-value {
		display: inline-flex;
		color: var(--fds-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.slider-value :global(.text-block) {
		color: inherit;
		font-size: inherit;
		line-height: inherit;
	}

	.rgb-row {
		display: flex;
		gap: 8px;
	}

	.rgb-field {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.rgb-input {
		width: 100%;
		box-sizing: border-box;
		height: 30px;
		padding: 4px 8px;
		border: 1px solid var(--fds-control-stroke-default);
		border-bottom-color: var(--fds-control-strong-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-default);
		color: var(--fds-text-primary);
		font: inherit;
		font-variant-numeric: tabular-nums;
		outline: none;
	}

	.rgb-input:focus {
		border-color: var(--fds-accent-default);
		box-shadow: 0 0 0 1px var(--fds-accent-default);
	}

	.preset-block {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.preset-row {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		padding-bottom: 2px;
		scrollbar-width: none;
	}

	.preset-row::-webkit-scrollbar {
		display: none;
	}

	.preset-chip {
		flex: 0 0 auto;
		height: 30px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 0 10px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: 999px;
		background-color: transparent;
		color: var(--fds-text-secondary);
		font: inherit;
		font-size: var(--fds-caption-font-size);
		cursor: pointer;
	}

	.preset-chip:hover {
		background-color: var(--fds-subtle-fill-secondary);
		border-color: var(--fds-control-stroke-default);
		color: var(--fds-text-primary);
	}

	.preset-chip:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.preset-dot {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.18);
	}

	.empty-search {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 24px 16px;
		border: 1px dashed var(--fds-divider-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		text-align: center;
	}

	/* --- CSS sekmesi -------------------------------------------------------- */
	.code-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-card-background-default);
	}

	.code-title {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.code-actions {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.code-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	/* Panel içindeki tüm slider'lar: daha görünür ray ve daha büyük topuz. */
	.panel-scroll :global(.slider.orientation-horizontal) {
		block-size: 28px;
		min-block-size: 28px;
	}

	.panel-scroll :global(.slider-rail) {
		block-size: 5px;
		background-color: var(--fds-control-strong-stroke-default);
	}

	.panel-scroll :global(.slider.disabled .slider-rail),
	.panel-scroll :global(.slider.disabled .slider-track) {
		background-color: var(--fds-control-fill-disabled);
	}

	.panel-scroll :global(.slider-thumb) {
		inline-size: 18px;
		block-size: 18px;
		background-color: var(--fds-solid-background-base);
		box-shadow: 0 0 0 1px var(--fds-control-strong-stroke-default);
	}

	.panel-scroll :global(.slider-thumb:before) {
		inline-size: 10px;
		block-size: 10px;
		background-color: var(--fds-accent-default);
	}

	.panel-scroll :global(.hue-slider .slider-rail) {
		background: linear-gradient(
			to right,
			#f00 0%,
			#ff0 17%,
			#0f0 33%,
			#0ff 50%,
			#00f 67%,
			#f0f 83%,
			#f00 100%
		) !important;
	}

	.panel-scroll :global(.hue-slider .slider-track) {
		background: transparent !important;
	}

	:global(.menu-flyout-item.menu-danger) {
		color: var(--fds-system-critical);
	}

	/* Seçici: üç yol alt alta ve eşit genişlikte. Yan yana dizilseydi en uzun
	   etiket ("CSS dosyası aç…") diğerlerini ezer, hangisinin birincil yol
	   olduğu da kaybolurdu. */
	.starter {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.starter :global(.button) {
		justify-content: flex-start;
	}

	/* Proje listesi: diyalog dar olduğu için ana ekrandaki kart ızgarası değil,
	   satır satır bir liste — her satır tek başına tıklanabilir bir düğme. */
	.starter-projects {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: 320px;
		overflow-y: auto;
	}

	.starter-project {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		width: 100%;
		box-sizing: border-box;
		padding: 8px 12px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		cursor: pointer;
		text-align: left;
		transition: background-color var(--fds-control-fast-duration) ease;
	}

	.starter-project:hover {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.starter-project:active {
		background-color: var(--fds-subtle-fill-tertiary);
	}

	.gap {
		margin-left: 6px;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	:global(.combo-box-dropdown) {
		scrollbar-width: none !important;
		-ms-overflow-style: none !important;
	}

	:global(.combo-box-dropdown::-webkit-scrollbar) {
		display: none !important;
		width: 0 !important;
		height: 0 !important;
		background: transparent !important;
	}
</style>
