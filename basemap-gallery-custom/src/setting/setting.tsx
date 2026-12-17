/** @jsx jsx */
/** @jsxFrag React.Fragment */
import { React, jsx, ImmutableObject, css } from 'jimu-core'
import { MapWidgetSelector, SettingSection, SettingRow } from 'jimu-ui/advanced/setting-components'
import {
    TextInput,
    Label,
    Switch,
    Button,
    Loading,
    Alert,
    TextArea,
    Tooltip,
    CollapsablePanel,
    Select,
    Option
} from 'jimu-ui'
import { hooks as __exbI18nHooks } from 'jimu-core';
import __exbI18nMessages from './translations/default';
import { __setIntl, __t } from './i18n-t'
// Pure helpers shared with the runtime. No esri imports in this file or in that one:
// the settings bundle loads in the Builder, which has no map (playbook 12.1).
import {
    type BasemapItem,
    type UrlLayerType,
    URL_LAYER_TYPES,
    detectUrlLayerType,
    isArcGisRestUrl,
    isHttpUrl,
    isUrlBasemap,
    isUrlLayerType,
    layerTypeFromServiceInfo,
    normalizeServiceUrl,
    titleFromServiceInfo,
    titleFromUrl,
    urlBasemapId,
    coverCrop,
    isDataImageUrl,
    normalizeThumbnailUrl,
    THUMBNAIL_WIDTH,
    THUMBNAIL_HEIGHT
} from '../runtime/basemapSource'

// Largest image file the thumbnail picker will read. The stored copy is resized to the
// card size and is roughly 10 to 20 KB whatever the source.
const THUMBNAIL_FILE_LIMIT = 10 * 1024 * 1024

/** What an edit of a Selected Basemaps card can change. */
interface EditDraft {
    title: string
    thumbnailUrl: string
    url: string
    layerType: UrlLayerType
}

/** Outcome of asking a service URL about itself (settings side, plain fetch). */
interface UrlResolution {
    ok: boolean
    layerType?: UrlLayerType
    title?: string
    unverified?: boolean
    errorKey?: string
    errorValues?: Record<string, string>
}


const { useState, useEffect, useRef } = React

interface SectionState {
    map: boolean
    appearance: boolean
    portalSource: boolean
    browsePortal: boolean
    addFromUrl: boolean
    importExport: boolean
    selectedBasemaps: boolean
}

type SizeOption = 'xs' | 'sm' | 'md' | 'lg' | 'xl'
type DisplayMode = 'grid' | 'list'

interface Config {
    portalUrl?: string
    basemaps?: BasemapItem[]
    defaultBasemapId?: string
    size?: SizeOption
    displayMode?: DisplayMode
    enableCompare?: boolean
    compareDirection?: 'horizontal' | 'vertical'
    showHelp?: boolean
}

export type IMConfig = ImmutableObject<Config>

const SIZE_OPTIONS: { value: SizeOption, label: string }[] = [
    { value: 'xs', get label () { return __t("extraSmall") } },
    { value: 'sm', get label () { return __t("small") } },
    { value: 'md', get label () { return __t("mediumDefault") } },
    { value: 'lg', get label () { return __t("large") } },
    { value: 'xl', get label () { return __t("extraLarge") } }
]

const DISPLAY_MODE_OPTIONS: { value: DisplayMode, label: string }[] = [
    { value: 'grid', get label () { return __t("gridThumbnails") } },
    { value: 'list', get label () { return __t("listRows") } }
]

// Labels for the layer classes a URL basemap can use (keys live in translations/default.ts)
const LAYER_TYPE_LABEL_KEYS: Record<UrlLayerType, string> = {
    auto: 'autoDetect',
    tile: 'layerTypeTile',
    'map-image': 'layerTypeMapImage',
    'vector-tile': 'layerTypeVectorTile',
    imagery: 'layerTypeImagery',
    'imagery-tile': 'layerTypeImageryTile',
    wms: 'layerTypeWms',
    wmts: 'layerTypeWmts'
}

const LAYER_TYPE_OPTIONS: { value: UrlLayerType, label: string }[] = (['auto', ...URL_LAYER_TYPES] as UrlLayerType[]).map(value => ({
    value,
    get label () { return __t(LAYER_TYPE_LABEL_KEYS[value]) }
}))

type SettingProps = {
    config: IMConfig
    onSettingChange: (settings: any, ...rest: any[]) => void
    useDataSources?: any
    intl?: any
    theme?: any
    portalUrl?: string
    [key: string]: any
    id: string
    useMapWidgetIds?: string[] | any
}

const Setting = (props: SettingProps) => {
  __setIntl((props as any).intl)
  const t = __exbI18nHooks.useTranslation(__exbI18nMessages);
    const [useCustomPortal, setUseCustomPortal] = useState(!!props.config?.portalUrl)
    const [portalItems, setPortalItems] = useState<BasemapItem[]>([])
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string>(null)
    const [searchText, setSearchText] = useState('')
    const [importXml, setImportXml] = useState('')
    const [importError, setImportError] = useState<string>(null)
    const [importSuccess, setImportSuccess] = useState(false)
    const [exportXml, setExportXml] = useState('')
    const fileInputRef = useRef<HTMLInputElement>(null)

    // Add basemap from URL form
    const [urlInput, setUrlInput] = useState('')
    const [urlLayerType, setUrlLayerType] = useState<UrlLayerType>('auto')
    const [urlTitle, setUrlTitle] = useState('')
    const [urlThumbnail, setUrlThumbnail] = useState('')
    const [urlBusy, setUrlBusy] = useState(false)
    const [urlError, setUrlError] = useState<string>(null)
    const [urlNotice, setUrlNotice] = useState<string>(null)
    const [urlThumbError, setUrlThumbError] = useState<string>(null)
    const thumbFileRef = useRef<HTMLInputElement>(null)
    const editThumbFileRef = useRef<HTMLInputElement>(null)
    // Always the latest config, for handlers that run after an await
    const configRef = useRef(props.config)
    configRef.current = props.config

    // Edit mode on one Selected Basemaps card at a time
    const [editingId, setEditingId] = useState<string>(null)
    const [editDraft, setEditDraft] = useState<EditDraft>(null)
    const [editBusy, setEditBusy] = useState(false)
    const [editError, setEditError] = useState<string>(null)
    const [editNotice, setEditNotice] = useState<string>(null)

    // Section collapse state
    const [openSections, setOpenSections] = useState<SectionState>({
        map: true,
        appearance: true,
        portalSource: true,
        browsePortal: true,
        addFromUrl: false,
        importExport: false,
        selectedBasemaps: true
    })

    const toggleSection = (section: keyof SectionState) => {
        setOpenSections(prev => ({
            ...prev,
            [section]: !prev[section]
        }))
    }

    // Generate XML from current config
    const generateExportXml = (): string => {
        const basemaps = props.config?.basemaps
            ? (props.config.basemaps as any).asMutable?.() || [...(props.config.basemaps as any)]
            : []

        let xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
        xml += '<BasemapGalleryConfig>\n'

        if (props.config?.portalUrl) {
            xml += `  <portalUrl>${escapeXml(props.config.portalUrl)}</portalUrl>\n`
        }

        if (props.config?.defaultBasemapId) {
            xml += `  <defaultBasemapId>${escapeXml(props.config.defaultBasemapId)}</defaultBasemapId>\n`
        }

        if (props.config?.size) {
            xml += `  <size>${escapeXml(props.config.size)}</size>\n`
        }

        if (props.config?.displayMode) {
            xml += `  <displayMode>${escapeXml(props.config.displayMode)}</displayMode>\n`
        }

        if (props.config?.compareDirection === 'vertical') {
            xml += '  <compareDirection>vertical</compareDirection>\n'
        }
        if (props.config?.enableCompare === false) {
            xml += '  <enableCompare>false</enableCompare>\n'
        }

        if (basemaps.length > 0) {
            xml += '  <basemaps>\n'
            basemaps.forEach((b: BasemapItem) => {
                xml += '    <basemap>\n'
                xml += `      <id>${escapeXml(b.id)}</id>\n`
                xml += `      <title>${escapeXml(b.title)}</title>\n`
                if (isUrlBasemap(b)) {
                    // A service URL entry: the id is derived from the url on import,
                    // so the url and layer type are what actually travel.
                    xml += `      <url>${escapeXml(b.url)}</url>\n`
                    xml += `      <layerType>${escapeXml(b.layerType || 'auto')}</layerType>\n`
                }
                if (b.thumbnailUrl) {
                    xml += `      <thumbnailUrl>${escapeXml(b.thumbnailUrl)}</thumbnailUrl>\n`
                }
                xml += '    </basemap>\n'
            })
            xml += '  </basemaps>\n'
        }

        xml += '</BasemapGalleryConfig>'
        return xml
    }

    const escapeXml = (str: string): string => {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;')
    }

    const parseXml = (xmlString: string): { portalUrl?: string, defaultBasemapId?: string, size?: SizeOption, displayMode?: DisplayMode, enableCompare?: boolean, compareDirection?: 'horizontal' | 'vertical', basemaps: BasemapItem[] } | null => {
        try {
            const parser = new DOMParser()
            const doc = parser.parseFromString(xmlString, 'text/xml')

            const parseError = doc.querySelector('parsererror')
            if (parseError) {
                throw new Error('Invalid XML format')
            }

            const root = doc.querySelector('BasemapGalleryConfig')
            if (!root) {
                throw new Error('Missing BasemapGalleryConfig root element')
            }

            const result: { portalUrl?: string, defaultBasemapId?: string, size?: SizeOption, displayMode?: DisplayMode, enableCompare?: boolean, compareDirection?: 'horizontal' | 'vertical', basemaps: BasemapItem[] } = {
                basemaps: []
            }

            const portalUrlEl = root.querySelector('portalUrl')
            if (portalUrlEl?.textContent) {
                result.portalUrl = portalUrlEl.textContent
            }

            const defaultBasemapIdEl = root.querySelector('defaultBasemapId')
            if (defaultBasemapIdEl?.textContent) {
                result.defaultBasemapId = defaultBasemapIdEl.textContent
            }

            const sizeEl = root.querySelector('size')
            if (sizeEl?.textContent) {
                const sizeValue = sizeEl.textContent.trim() as SizeOption
                if (['xs', 'sm', 'md', 'lg', 'xl'].includes(sizeValue)) {
                    result.size = sizeValue
                }
            }

            const displayModeEl = root.querySelector('displayMode')
            if (displayModeEl?.textContent) {
                const displayModeValue = displayModeEl.textContent.trim() as DisplayMode
                if (['grid', 'list'].includes(displayModeValue)) {
                    result.displayMode = displayModeValue
                }
            }

            const compareDirectionEl = root.querySelector('compareDirection')
            if (compareDirectionEl?.textContent) {
                const directionValue = compareDirectionEl.textContent.trim().toLowerCase()
                if (directionValue === 'horizontal' || directionValue === 'vertical') {
                    result.compareDirection = directionValue
                }
            }

            const enableCompareEl = root.querySelector('enableCompare')
            if (enableCompareEl?.textContent) {
                const enableCompareValue = enableCompareEl.textContent.trim().toLowerCase()
                if (enableCompareValue === 'true' || enableCompareValue === 'false') {
                    result.enableCompare = enableCompareValue === 'true'
                }
            }

            const basemapEls = root.querySelectorAll('basemaps > basemap')
            basemapEls.forEach(basemapEl => {
                const id = basemapEl.querySelector('id')?.textContent?.trim()
                const title = basemapEl.querySelector('title')?.textContent
                const thumbnailUrl = basemapEl.querySelector('thumbnailUrl')?.textContent
                const rawUrl = basemapEl.querySelector('url')?.textContent?.trim() || ''
                const url = normalizeServiceUrl(rawUrl)
                const layerTypeRaw = basemapEl.querySelector('layerType')?.textContent?.trim().toLowerCase()

                if (rawUrl) {
                    // Service URL entry. A url that is not http(s) is dropped rather than
                    // falling through as a portal item that could never load. The id is
                    // always recomputed from the url so a hand-edited or older file cannot
                    // carry a mismatched id, and a missing title comes from the url.
                    if (!isHttpUrl(url)) return
                    result.basemaps.push({
                        id: urlBasemapId(url),
                        title: title?.trim() || titleFromUrl(url),
                        url: url,
                        layerType: isUrlLayerType(layerTypeRaw) ? layerTypeRaw : 'auto',
                        thumbnailUrl: thumbnailUrl || undefined
                    })
                } else if (id && title) {
                    result.basemaps.push({
                        id: id,
                        title: title,
                        thumbnailUrl: thumbnailUrl || undefined
                    })
                }
            })

            return result
        } catch {
            return null
        }
    }

    const handleExport = () => {
        const xml = generateExportXml()
        setExportXml(xml)
    }

    const handleCopyExport = () => {
        navigator.clipboard.writeText(exportXml)
    }

    const handleDownloadExport = () => {
        const xml = generateExportXml()
        const blob = new Blob([xml], { type: 'application/xml' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'basemap-gallery-config.xml'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
    }

    const handleImport = () => {
        setImportError(null)
        setImportSuccess(false)

        if (!importXml.trim()) {
            setImportError('Please enter XML configuration')
            return
        }

        const parsed = parseXml(importXml)
        if (!parsed) {
            setImportError('Failed to parse XML. Check the format and try again.')
            return
        }

        let newConfig = props.config

        if (parsed.portalUrl) {
            newConfig = newConfig.set('portalUrl', parsed.portalUrl)
            setUseCustomPortal(true)
        } else {
            newConfig = newConfig.set('portalUrl', null)
            setUseCustomPortal(false)
        }

        newConfig = newConfig.set('basemaps', parsed.basemaps)
        // The default must point at an entry that was actually imported
        const importedDefault = parsed.basemaps.some(b => b.id === parsed.defaultBasemapId) ? parsed.defaultBasemapId : null
        newConfig = newConfig.set('defaultBasemapId', importedDefault || (parsed.basemaps.length > 0 ? parsed.basemaps[0].id : null))

        if (parsed.size) {
            newConfig = newConfig.set('size', parsed.size)
        }

        if (parsed.displayMode) {
            newConfig = newConfig.set('displayMode', parsed.displayMode)
        }

        // Missing element means the exporting app used the default (on)
        newConfig = newConfig.set('enableCompare', parsed.enableCompare !== false)
        // Missing element means the exporting app used the default (left and right)
        newConfig = newConfig.set('compareDirection', parsed.compareDirection || 'horizontal')

        props.onSettingChange({
            id: props.id,
            config: newConfig
        })

        setImportSuccess(true)
        setImportXml('')
        setTimeout(() => setImportSuccess(false), 3000)
    }

    const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        const reader = new FileReader()
        reader.onload = (event) => {
            const content = event.target?.result as string
            setImportXml(content)
        }
        reader.onerror = () => {
            setImportError('Failed to read file')
        }
        reader.readAsText(file)

        if (fileInputRef.current) {
            fileInputRef.current.value = ''
        }
    }

    const getPortalUrl = (): string => {
        const url = props.config?.portalUrl || props.portalUrl || 'https://www.arcgis.com'
        return url.endsWith('/') ? url.slice(0, -1) : url
    }

    const isItemId = (text: string): boolean => {
        return /^[a-f0-9]{32}$/i.test(text.trim())
    }

    const fetchItemById = async (itemId: string): Promise<BasemapItem | null> => {
        const portalUrl = getPortalUrl()
        try {
            const response = await fetch(`${portalUrl}/sharing/rest/content/items/${itemId}?f=json`)
            if (!response.ok) return null

            const item = await response.json()
            if (item.error) return null

            // Only Web Maps and Vector Tile Services work as basemaps
            const validTypes = ['Web Map', 'Vector Tile Service']
            if (!validTypes.includes(item.type)) return null

            return {
                id: item.id,
                title: item.title,
                thumbnailUrl: item.thumbnail
                    ? `${portalUrl}/sharing/rest/content/items/${item.id}/info/${item.thumbnail}`
                    : null
            }
        } catch {
            return null
        }
    }

    const fetchBasemaps = async () => {
        setIsLoading(true)
        setError(null)

        try {
            const portalUrl = getPortalUrl()

            if (searchText && isItemId(searchText)) {
                const item = await fetchItemById(searchText.trim())
                if (item) {
                    setPortalItems([item])
                } else {
                    setPortalItems([])
                    setError(__t("itemNotFoundOrItIs"))
                }
                setIsLoading(false)
                return
            }

            const safeSearch = searchText.replace(/["\\]/g, ' ').trim()
            const query = safeSearch
                ? `(title:"${safeSearch}" OR "${safeSearch}") AND (type:"Web Map" OR type:"Vector Tile Service")`
                : '(type:"Web Map" AND tags:basemap) OR (type:"Vector Tile Service" AND typekeywords:basemap)'

            const params = new URLSearchParams({
                q: query,
                num: '20',
                sortField: 'title',
                sortOrder: 'asc',
                f: 'json'
            })

            const response = await fetch(`${portalUrl}/sharing/rest/search?${params}`)

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`)
            }

            const data = await response.json()

            if (data.error) {
                throw new Error(data.error.message || 'Portal query failed')
            }

            const items: BasemapItem[] = (data.results || []).map((item: any) => ({
                id: item.id,
                title: item.title,
                thumbnailUrl: item.thumbnail
                    ? `${portalUrl}/sharing/rest/content/items/${item.id}/info/${item.thumbnail}`
                    : null
            }))

            setPortalItems(items)
        } catch (err) {
            setError(__t("failedToLoadItemsMessage", { message: err.message }))
        } finally {
            setIsLoading(false)
        }
    }

    useEffect(() => {
        fetchBasemaps()
    }, [props.config?.portalUrl, props.portalUrl])

    const onMapWidgetSelected = (useMapWidgetIds: string[]) => {
        props.onSettingChange({
            id: props.id,
            useMapWidgetIds: useMapWidgetIds
        })
    }

    const handlePortalUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('portalUrl', e.target.value || null)
        })
    }

    const handleCustomPortalToggle = (evt: React.ChangeEvent<HTMLInputElement>) => {
        const checked = evt.target.checked
        setUseCustomPortal(checked)
        if (!checked) {
            props.onSettingChange({
                id: props.id,
                config: props.config.set('portalUrl', null)
            })
        }
    }

    const handleSizeChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('size', evt.target.value as SizeOption)
        })
    }

    const handleDisplayModeChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('displayMode', evt.target.value as DisplayMode)
        })
    }

    const handleEnableCompareChange = (evt: React.ChangeEvent<HTMLInputElement>) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('enableCompare', evt.target.checked)
        })
    }

    const handleCompareDirectionChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('compareDirection', evt.target.value === 'vertical' ? 'vertical' : 'horizontal')
        })
    }

    const handleAddBasemap = (item: BasemapItem) => {
        // Read through the ref: the URL form calls this after a network round trip, and the
        // config may have changed in between (browse add, remove, reorder, import).
        const config = configRef.current
        const currentBasemaps = config?.basemaps
            ? (config.basemaps as any).asMutable?.() || [...(config.basemaps as any)]
            : []

        if (currentBasemaps.some((b: BasemapItem) => b.id === item.id)) return

        const updatedBasemaps = [...currentBasemaps, item]

        let newConfig = config.set('basemaps', updatedBasemaps)

        if (updatedBasemaps.length === 1) {
            newConfig = newConfig.set('defaultBasemapId', item.id)
        }

        props.onSettingChange({
            id: props.id,
            config: newConfig
        })
    }

    const layerTypeLabel = (type?: UrlLayerType): string => __t(LAYER_TYPE_LABEL_KEYS[isUrlLayerType(type) ? type : 'auto'])

    const resetUrlForm = () => {
        setUrlInput('')
        setUrlLayerType('auto')
        setUrlTitle('')
        setUrlThumbnail('')
    }

    // Add a basemap from a service endpoint. ArcGIS REST services are asked for their
    // description (plain fetch, no esri modules in the settings bundle) so a dynamic map
    // service does not get added as a cached tile layer, and so the title comes from the
    // service when the user left it blank. WMS and WMTS are recognized from the URL alone.
    const readBasemaps = (): BasemapItem[] => configRef.current?.basemaps
        ? (configRef.current.basemaps as any).asMutable?.() || [...(configRef.current.basemaps as any)]
        : []

    const sameService = (a: string, b: string): boolean => normalizeServiceUrl(a).toLowerCase() === normalizeServiceUrl(b).toLowerCase()

    // Ask the service about itself so a dynamic map service does not get added as a cached
    // tile layer, and so a blank title comes from the service. Plain fetch, no esri modules
    // in the settings bundle. An explicit layer type survives a failed probe; auto-detect
    // does not, because guessing wrong produces a layer that silently never draws.
    const resolveServiceUrl = async (url: string, chosenType: UrlLayerType, typedTitle: string): Promise<UrlResolution> => {
        let layerType: UrlLayerType = chosenType
        let title = typedTitle.trim()
        let unverified = false
        // What the URL alone says. A VectorTileServer is a vector tile layer whatever the
        // probe answers, so a secured one (499 Token Required to an anonymous fetch) can
        // still be added; the layer signs in through the app at runtime.
        const fromUrl = detectUrlLayerType(url)

        if (isArcGisRestUrl(url)) {
            let info: any = null
            try {
                const sep = url.includes('?') ? '&' : '?'
                const response = await fetch(`${url}${sep}f=json`)
                if (!response.ok) throw new Error(`HTTP ${response.status}`)
                info = await response.json()
                if (info?.error) throw new Error(info.error.message || `Error ${info.error.code || ''}`.trim())
            } catch (err) {
                if (layerType === 'auto' && fromUrl === 'auto') {
                    return { ok: false, errorKey: 'urlCouldNotReach', errorValues: { message: err?.message || String(err) } }
                }
                if (layerType === 'auto') layerType = fromUrl
                unverified = true
            }
            if (info && layerType === 'auto') {
                layerType = layerTypeFromServiceInfo(url, info) || 'auto'
            }
            if (!title) {
                title = info ? titleFromServiceInfo(url, info) : titleFromUrl(url)
            }
        } else {
            if (layerType === 'auto') layerType = detectUrlLayerType(url)
            if (!title) title = titleFromUrl(url)
        }

        if (layerType === 'auto') {
            return { ok: false, errorKey: 'urlChooseLayerType' }
        }
        return { ok: true, layerType, title: title || titleFromUrl(url), unverified }
    }

    const handleAddFromUrl = async () => {
        setUrlError(null)
        setUrlNotice(null)

        const url = normalizeServiceUrl(urlInput)
        if (!url || !isHttpUrl(url)) {
            setUrlError(__t('urlInvalid'))
            return
        }

        const id = urlBasemapId(url)
        const alreadyAdded = (): boolean => readBasemaps().some(b => b.id === id || (isUrlBasemap(b) && sameService(b.url, url)))
        if (alreadyAdded()) {
            setUrlError(__t('urlAlreadyAdded'))
            return
        }

        setUrlBusy(true)
        try {
            const resolved = await resolveServiceUrl(url, urlLayerType, urlTitle)
            if (!resolved.ok) {
                setUrlError(__t(resolved.errorKey, resolved.errorValues))
                return
            }
            // The probe took time; someone may have added this service meanwhile
            if (alreadyAdded()) {
                setUrlError(__t('urlAlreadyAdded'))
                return
            }

            const item: BasemapItem = {
                id,
                title: resolved.title,
                url,
                layerType: resolved.layerType,
                thumbnailUrl: normalizeThumbnailUrl(urlThumbnail) || undefined
            }
            handleAddBasemap(item)
            resetUrlForm()
            setUrlNotice(resolved.unverified ? __t('urlAddedWithoutCheck') : __t('basemapAddedFromUrl'))
        } finally {
            setUrlBusy(false)
        }
    }

    // Turn a picked image file into a small data: URL the size of a gallery card. The copy
    // lives in the widget config, so it travels with the XML export and needs no upload.
    const fileToThumbnail = (file: File): Promise<string> => new Promise((resolve, reject) => {
        if (!file) { reject(new Error('no file')); return }
        if (file.size > THUMBNAIL_FILE_LIMIT) { reject(new Error('too-large')); return }
        const objectUrl = URL.createObjectURL(file)
        const img = new Image()
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas')
                canvas.width = THUMBNAIL_WIDTH
                canvas.height = THUMBNAIL_HEIGHT
                const ctx = canvas.getContext('2d')
                if (!ctx) throw new Error('no-canvas')
                const { sx, sy, sw, sh } = coverCrop(img.naturalWidth || img.width, img.naturalHeight || img.height, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
                resolve(canvas.toDataURL('image/jpeg', 0.82))
            } catch (err) {
                reject(err)
            } finally {
                URL.revokeObjectURL(objectUrl)
            }
        }
        img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('not-image')) }
        img.src = objectUrl
    })

    const thumbnailErrorText = (err: any): string =>
        err?.message === 'too-large' ? __t('imageTooLarge') : __t('imageNotReadable')

    const handleThumbFile = async (e: React.ChangeEvent<HTMLInputElement>, target: 'add' | 'edit') => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        try {
            const dataUrl = await fileToThumbnail(file)
            if (target === 'add') {
                setUrlThumbError(null)
                setUrlThumbnail(dataUrl)
            } else {
                setEditError(null)
                setEditDraft(prev => prev ? { ...prev, thumbnailUrl: dataUrl } : prev)
            }
        } catch (err) {
            if (target === 'add') setUrlThumbError(thumbnailErrorText(err))
            else setEditError(thumbnailErrorText(err))
        }
    }

    // ---- Edit an existing Selected Basemaps entry in place ----
    const beginEdit = (item: BasemapItem) => {
        setEditError(null)
        setEditNotice(null)
        setEditingId(item.id)
        setEditDraft({
            title: item.title || '',
            thumbnailUrl: item.thumbnailUrl || '',
            url: item.url || '',
            layerType: isUrlLayerType(item.layerType) ? item.layerType : 'auto'
        })
    }

    const cancelEdit = () => {
        setEditingId(null)
        setEditDraft(null)
        setEditError(null)
    }

    const saveEdit = async () => {
        if (!editingId || !editDraft) return
        setEditError(null)
        const basemaps = readBasemaps()
        const index = basemaps.findIndex(b => b.id === editingId)
        if (index < 0) { cancelEdit(); return }
        const current = basemaps[index]
        const title = editDraft.title.trim()
        const thumbnailUrl = normalizeThumbnailUrl(editDraft.thumbnailUrl) || undefined

        setEditBusy(true)
        try {
            let updated: BasemapItem
            if (isUrlBasemap(current)) {
                const url = normalizeServiceUrl(editDraft.url)
                if (!url || !isHttpUrl(url)) {
                    setEditError(__t('urlInvalid'))
                    return
                }
                const urlChanged = !sameService(url, current.url)
                const typeChanged = editDraft.layerType !== (current.layerType || 'auto')
                const newId = urlChanged ? urlBasemapId(url) : current.id
                if (urlChanged && basemaps.some((b, i) => i !== index && (b.id === newId || (isUrlBasemap(b) && sameService(b.url, url))))) {
                    setEditError(__t('urlAlreadyAdded'))
                    return
                }
                let layerType: UrlLayerType = editDraft.layerType
                let resolvedTitle = title
                if (urlChanged || typeChanged || layerType === 'auto') {
                    // Re-check the service when the address or the type changed, or when
                    // the user asked for auto-detect again
                    const resolved = await resolveServiceUrl(url, layerType, title)
                    if (!resolved.ok) {
                        setEditError(__t(resolved.errorKey, resolved.errorValues))
                        return
                    }
                    layerType = resolved.layerType
                    resolvedTitle = title || resolved.title
                }
                updated = { ...current, id: newId, url, layerType, title: resolvedTitle || current.title, thumbnailUrl }
            } else {
                updated = { ...current, title: title || current.title, thumbnailUrl }
            }

            // Re-read: the config may have moved while the probe ran
            const latest = readBasemaps()
            const latestIndex = latest.findIndex(b => b.id === editingId)
            if (latestIndex < 0) { cancelEdit(); return }
            const next = [...latest]
            next[latestIndex] = updated
            let newConfig = configRef.current.set('basemaps', next)
            if (configRef.current?.defaultBasemapId === editingId && updated.id !== editingId) {
                newConfig = newConfig.set('defaultBasemapId', updated.id)
            }
            props.onSettingChange({ id: props.id, config: newConfig })
            setEditingId(null)
            setEditDraft(null)
            setEditNotice(__t('basemapUpdated'))
            setTimeout(() => setEditNotice(null), 3000)
        } finally {
            setEditBusy(false)
        }
    }

    const handleEditKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !editBusy) void saveEdit()
        if (e.key === 'Escape') cancelEdit()
    }

    const handleUrlKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !urlBusy) {
            void handleAddFromUrl()
        }
    }

    const handleRemoveBasemap = (itemId: string) => {
        const currentBasemaps = props.config?.basemaps
            ? (props.config.basemaps as any).asMutable?.() || [...(props.config.basemaps as any)]
            : []
        const updatedBasemaps = currentBasemaps.filter((b: BasemapItem) => b.id !== itemId)

        let newConfig = props.config.set('basemaps', updatedBasemaps)

        if (props.config?.defaultBasemapId === itemId) {
            newConfig = newConfig.set('defaultBasemapId', updatedBasemaps.length > 0 ? updatedBasemaps[0].id : null)
        }

        props.onSettingChange({
            id: props.id,
            config: newConfig
        })
    }

    const handleSetDefault = (itemId: string) => {
        props.onSettingChange({
            id: props.id,
            config: props.config.set('defaultBasemapId', itemId)
        })
    }

    const handleMoveUp = (index: number) => {
        if (index === 0) return

        const currentBasemaps = props.config?.basemaps
            ? (props.config.basemaps as any).asMutable?.() || [...(props.config.basemaps as any)]
            : []

        const newBasemaps = [...currentBasemaps]
        const temp = newBasemaps[index - 1]
        newBasemaps[index - 1] = newBasemaps[index]
        newBasemaps[index] = temp

        props.onSettingChange({
            id: props.id,
            config: props.config.set('basemaps', newBasemaps)
        })
    }

    const handleMoveDown = (index: number) => {
        const currentBasemaps = props.config?.basemaps
            ? (props.config.basemaps as any).asMutable?.() || [...(props.config.basemaps as any)]
            : []

        if (index >= currentBasemaps.length - 1) return

        const newBasemaps = [...currentBasemaps]
        const temp = newBasemaps[index + 1]
        newBasemaps[index + 1] = newBasemaps[index]
        newBasemaps[index] = temp

        props.onSettingChange({
            id: props.id,
            config: props.config.set('basemaps', newBasemaps)
        })
    }

    const handleSearch = () => {
        fetchBasemaps()
    }

    const handleSearchKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            fetchBasemaps()
        }
    }

    const isSelected = (itemId: string): boolean => {
        const currentBasemaps = props.config?.basemaps || []
        return (currentBasemaps as any).some?.((b: BasemapItem) => b.id === itemId) || false
    }

    const selectedBasemaps: BasemapItem[] = props.config?.basemaps
        ? (props.config.basemaps as any).asMutable?.() || [...(props.config.basemaps as any)]
        : []

    const defaultBasemapId = props.config?.defaultBasemapId

    const settingStyles = css`
    .widget-setting {
      height: 100%;
      overflow-y: auto;
    }

    .basemap-list-item {
      display: flex;
      flex-direction: column;
      padding: 8px;
      margin-bottom: 8px;
      background-color: var(--sys-color-surface-2);
      border: 1px solid var(--sys-color-divider-primary);
      border-radius: 4px;
    }

    .basemap-list-item:hover {
      background-color: var(--sys-color-surface-3);
    }

    .basemap-list-item-top {
      display: flex;
      align-items: center;
    }

    .sort-buttons {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-right: 8px;
    }

    .sort-btn {
      padding: 2px 6px;
      min-width: 24px;
      height: 20px;
      font-size: 10px;
      line-height: 1;
    }

    .default-btn {
      padding: 4px;
      min-width: 32px;
      margin-right: 8px;
      font-size: 18px;
    }

    .default-btn.is-default {
      color: var(--sys-color-warning-main);
    }

    .basemap-thumbnail {
      width: 56px;
      height: 56px;
      object-fit: cover;
      border-radius: 4px;
      flex-shrink: 0;
      border: 1px solid var(--sys-color-divider-secondary);
    }

    .basemap-thumbnail-placeholder {
      width: 56px;
      height: 56px;
      border-radius: 4px;
      flex-shrink: 0;
      background-color: var(--sys-color-surface-3);
      border: 1px solid var(--sys-color-divider-secondary);
    }

    .basemap-info {
      flex: 1;
      padding: 8px 0 0 0;
    }

    .basemap-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--sys-color-text-primary);
      margin-bottom: 2px;
      word-wrap: break-word;
    }

    .basemap-id {
      font-size: 11px;
      color: var(--sys-color-text-tertiary);
      word-wrap: break-word;
    }

    .url-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    .url-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      min-width: 0;
      width: 100%;
    }

    .url-field-label {
      font-size: 12px;
      color: var(--sys-color-text-primary);
    }

    .url-field-hint {
      font-size: 11px;
      line-height: 1.4;
      color: var(--sys-color-text-tertiary);
    }

    .url-optional-heading {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--sys-color-text-secondary);
      padding-top: 8px;
      border-top: 1px solid var(--sys-color-divider-primary);
    }

    .thumb-row {
      display: flex;
      gap: 6px;
      align-items: center;
      min-width: 0;
    }

    .thumb-url-input {
      flex: 1 1 0%;
      min-width: 0;
    }

    .thumb-pick-btn {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .thumb-picked {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .thumb-preview {
      width: 80px;
      height: 60px;
      object-fit: cover;
      border-radius: 4px;
      border: 1px solid var(--sys-color-divider-primary);
      flex-shrink: 0;
    }

    .field-error {
      font-size: 11px;
      color: var(--sys-color-error-main);
    }

    .edit-btn {
      padding: 4px;
      min-width: 28px;
      margin-left: 4px;
    }

    .edit-btn.is-editing {
      color: var(--sys-color-primary-main);
    }

    .edit-form {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--sys-color-divider-primary);
    }

    .edit-actions {
      display: flex;
      gap: 8px;
    }

    .source-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.03em;
      padding: 0 5px;
      margin-right: 6px;
      border-radius: 3px;
      border: 1px solid var(--sys-color-divider-primary);
      color: var(--sys-color-text-secondary);
      vertical-align: middle;
    }

    .basemap-url {
      font-size: 11px;
      color: var(--sys-color-text-tertiary);
      word-break: break-all;
      margin-top: 2px;
    }

    .default-badge {
      font-size: 10px;
      color: var(--sys-color-warning-main);
      font-weight: 500;
      margin-left: 4px;
    }

    .remove-btn {
      margin-left: auto;
      flex-shrink: 0;
    }

    .browse-list {
      max-height: 300px;
      overflow-y: auto;
      border: 1px solid var(--sys-color-divider-primary);
      border-radius: 4px;
      background-color: var(--sys-color-surface-1);
    }

    .browse-item {
      display: flex;
      align-items: center;
      padding: 8px 12px;
      border-bottom: 1px solid var(--sys-color-divider-secondary);
      cursor: pointer;
      transition: background-color 0.15s;
    }

    .browse-item:last-child {
      border-bottom: none;
    }

    .browse-item:hover:not(.selected) {
      background-color: var(--sys-color-surface-2);
    }

    .browse-item.selected {
      background-color: var(--sys-color-primary-light);
    }

    .browse-thumbnail {
      width: 40px;
      height: 40px;
      object-fit: cover;
      border-radius: 4px;
      margin-right: 10px;
      flex-shrink: 0;
      border: 1px solid var(--sys-color-divider-secondary);
    }

    .browse-thumbnail-placeholder {
      width: 40px;
      height: 40px;
      border-radius: 4px;
      margin-right: 10px;
      flex-shrink: 0;
      background-color: var(--sys-color-surface-3);
      border: 1px solid var(--sys-color-divider-secondary);
    }

    .browse-title {
      flex: 1;
      font-size: 13px;
      color: var(--sys-color-text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .added-indicator {
      font-size: 12px;
      color: var(--sys-color-success-main);
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .search-container {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }

    .search-input {
      flex: 1;
      min-width: 0;
    }

    .search-btn {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .help-text {
      font-size: 12px;
      color: var(--sys-color-text-secondary);
      margin-bottom: 12px;
      line-height: 1.4;
    }

    .empty-message {
      padding: 24px;
      text-align: center;
      color: var(--sys-color-text-tertiary);
      font-size: 13px;
    }

    .loading-container {
      display: flex;
      justify-content: center;
      padding: 24px;
    }

    .import-export-section {
      margin-top: 8px;
    }

    .xml-textarea {
      width: 100%;
      min-height: 120px;
      font-family: monospace;
      font-size: 11px;
      resize: vertical;
    }

    .button-group {
      display: flex;
      gap: 8px;
      margin-top: 8px;
      flex-wrap: wrap;
    }

    .file-input-hidden {
      display: none;
    }

    .import-export-help {
      font-size: 11px;
      color: var(--sys-color-text-tertiary);
      margin-top: 4px;
      line-height: 1.4;
    }

    .collapsible-section {
      margin-bottom: 0;
    }

    .collapsible-section .jimu-widget-setting--section-header {
      cursor: pointer;
      user-select: none;
    }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      user-select: none;
      padding: 8px 0;
    }

    .section-header:hover {
      opacity: 0.8;
    }

    .section-title {
      font-size: 14px;
      font-weight: 500;
      color: var(--sys-color-text-primary);
    }

    .section-toggle {
      font-size: 12px;
      color: var(--sys-color-text-secondary);
      transition: transform 0.2s ease;
    }

    .section-toggle.collapsed {
      transform: rotate(-90deg);
    }

    .section-content {
      transition: max-height 0.3s ease, opacity 0.2s ease;
    }

    .section-content.collapsed {
      max-height: 0;
      opacity: 0;
      padding: 0;
      overflow: hidden;
    }

    .section-content.expanded {
      max-height: none;
      opacity: 1;
      overflow: visible;
    }

    .basemap-list-scroll {
      max-height: 500px;
      overflow-y: auto;
      border: 1px solid var(--sys-color-divider-primary);
      border-radius: 4px;
      padding: 4px;
    }
  `

    return (
        <div className='widget-setting' css={settingStyles}>
            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('map')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('map')}
                    aria-expanded={openSections.map}
                    aria-controls='section-map'
                >
                    <span className='section-title'>{t('map')}</span>
                    <span className={`section-toggle ${!openSections.map ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-map'
                    className={`section-content ${openSections.map ? 'expanded' : 'collapsed'}`}
                >
                    <SettingRow>
                        <MapWidgetSelector
                            useMapWidgetIds={props.useMapWidgetIds}
                            onSelect={onMapWidgetSelected}
                        />
                    </SettingRow>
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('appearance')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('appearance')}
                    aria-expanded={openSections.appearance}
                    aria-controls='section-appearance'
                >
                    <span className='section-title'>{t('appearance')}</span>
                    <span className={`section-toggle ${!openSections.appearance ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-appearance'
                    className={`section-content ${openSections.appearance ? 'expanded' : 'collapsed'}`}
                >
                    <SettingRow label={t('displayMode')} flow='no-wrap'>
                        <Select
                            value={props.config?.displayMode || 'grid'}
                            onChange={handleDisplayModeChange}
                            size='sm'
                            style={{ width: '150px' }}
                        >
                            {DISPLAY_MODE_OPTIONS.map(opt => (
                                <Option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </Option>
                            ))}
                        </Select>
                    </SettingRow>

                    <SettingRow label={t('displaySize')} flow='no-wrap'>
                        <Select
                            value={props.config?.size || 'md'}
                            onChange={handleSizeChange}
                            size='sm'
                            style={{ width: '150px' }}
                        >
                            {SIZE_OPTIONS.map(opt => (
                                <Option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </Option>
                            ))}
                        </Select>
                    </SettingRow>

                    <SettingRow label={t('compareBasemaps')} flow='no-wrap'>
                        <Switch
                            checked={props.config?.enableCompare !== false}
                            onChange={handleEnableCompareChange}
                            aria-label={t('showTheCompareButtonWhichPlaces')}
                        />
                    </SettingRow>

                    {props.config?.enableCompare !== false && (
                        <SettingRow label={t('compareDivider')} flow='no-wrap'>
                            <Select
                                value={props.config?.compareDirection === 'vertical' ? 'vertical' : 'horizontal'}
                                onChange={handleCompareDirectionChange}
                                size='sm'
                                style={{ width: '150px' }}
                                aria-label={t('compareDividerHint')}
                            >
                                <Option value='horizontal'>{t('compareDividerLeftRight')}</Option>
                                <Option value='vertical'>{t('compareDividerTopBottom')}</Option>
                            </Select>
                        </SettingRow>
                    )}
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('portalSource')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('portalSource')}
                    aria-expanded={openSections.portalSource}
                    aria-controls='section-portal-source'
                >
                    <span className='section-title'>{t('portalSource')}</span>
                    <span className={`section-toggle ${!openSections.portalSource ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-portal-source'
                    className={`section-content ${openSections.portalSource ? 'expanded' : 'collapsed'}`}
                >
                    <SettingRow label={t('useCustomPortal')} flow='no-wrap'>
                        <Switch
                            checked={useCustomPortal}
                            onChange={handleCustomPortalToggle}
                        />
                    </SettingRow>

                    {useCustomPortal && (
                        <SettingRow flow='wrap'>
                            <Label className='w-100'>
                                {t('portalUrl')}
                                <TextInput
                                    className='w-100 mt-1'
                                    placeholder='https://your-portal.com/portal'
                                    value={props.config?.portalUrl || ''}
                                    onChange={handlePortalUrlChange}
                                    onAcceptValue={fetchBasemaps}
                                />
                            </Label>
                        </SettingRow>
                    )}
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('browsePortal')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('browsePortal')}
                    aria-expanded={openSections.browsePortal}
                    aria-controls='section-browse-portal'
                >
                    <span className='section-title'>{t('browsePortalItems')}</span>
                    <span className={`section-toggle ${!openSections.browsePortal ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-browse-portal'
                    className={`section-content ${openSections.browsePortal ? 'expanded' : 'collapsed'}`}
                >
                    <div className='search-container'>
                        <TextInput
                            className='search-input'
                            placeholder={t('searchByTitleOrItemId')}
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            onKeyPress={handleSearchKeyPress}
                        />
                        <Button
                            className='search-btn'
                            type='primary'
                            onClick={handleSearch}
                            disabled={isLoading}
                        >
                            {t('search')}
                        </Button>
                    </div>

                    {error && (
                        <Alert type='error' text={error} className='mb-3' />
                    )}

                    {isLoading ? (
                        <div className='loading-container'>
                            <Loading />
                        </div>
                    ) : (
                        <div className='browse-list'>
                            {portalItems.length === 0 ? (
                                <div className='empty-message'>
                                    {t('noItemsFoundTryADifferent')}
                                </div>
                            ) : (
                                portalItems.map(item => {
                                    const selected = isSelected(item.id)
                                    return (
                                        <div
                                            key={item.id}
                                            className={`browse-item ${selected ? 'selected' : ''}`}
                                            onClick={() => !selected && handleAddBasemap(item)}
                                            role='button'
                                            tabIndex={0}
                                            onKeyPress={(e) => {
                                                if (e.key === 'Enter' && !selected) {
                                                    handleAddBasemap(item)
                                                }
                                            }}
                                        >
                                            {item.thumbnailUrl ? (
                                                <img
                                                    src={item.thumbnailUrl}
                                                    alt={item.title}
                                                    className='browse-thumbnail'
                                                />
                                            ) : (
                                                <div className='browse-thumbnail-placeholder' />
                                            )}
                                            <div className='browse-title' title={item.title}>
                                                {item.title}
                                            </div>
                                            {selected ? (
                                                <span className='added-indicator'>{t('added')}</span>
                                            ) : (
                                                <Button type='tertiary' size='sm'>{t('add')}</Button>
                                            )}
                                        </div>
                                    )
                                })
                            )}
                        </div>
                    )}
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('addFromUrl')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('addFromUrl')}
                    aria-expanded={openSections.addFromUrl}
                    aria-controls='section-add-from-url'
                >
                    <span className='section-title'>{t('addBasemapFromUrl')}</span>
                    <span className={`section-toggle ${!openSections.addFromUrl ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-add-from-url'
                    className={`section-content ${openSections.addFromUrl ? 'expanded' : 'collapsed'}`}
                >
                    <div className='help-text'>
                        {t('addFromUrlHelp')}
                    </div>

                    <div className='url-form'>
                        <label className='url-field'>
                            <span className='url-field-label'>{t('serviceUrl')}</span>
                            <TextInput
                                className='w-100 url-input'
                                size='sm'
                                placeholder={t('serviceUrlPlaceholder')}
                                value={urlInput}
                                onChange={(e) => setUrlInput(e.target.value)}
                                onKeyPress={handleUrlKeyPress}
                                disabled={urlBusy}
                            />
                            <span className='url-field-hint'>{t('serviceUrlHint')}</span>
                        </label>

                        <label className='url-field'>
                            <span className='url-field-label'>{t('layerType')}</span>
                            <Select
                                className='w-100'
                                value={urlLayerType}
                                onChange={(e) => setUrlLayerType(e.target.value as UrlLayerType)}
                                size='sm'
                                disabled={urlBusy}
                                aria-label={t('layerType')}
                            >
                                {LAYER_TYPE_OPTIONS.map(opt => (
                                    <Option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </Option>
                                ))}
                            </Select>
                        </label>

                        <div className='url-optional-heading'>{t('optional')}</div>

                        <label className='url-field'>
                            <span className='url-field-label'>{t('title')}</span>
                            <TextInput
                                className='w-100'
                                size='sm'
                                placeholder={t('titlePlaceholder')}
                                value={urlTitle}
                                onChange={(e) => setUrlTitle(e.target.value)}
                                onKeyPress={handleUrlKeyPress}
                                disabled={urlBusy}
                            />
                        </label>

                        <div className='url-field'>
                            <span className='url-field-label'>{t('thumbnail')}</span>
                            {isDataImageUrl(urlThumbnail) ? (
                                <div className='thumb-picked'>
                                    <img className='thumb-preview' src={urlThumbnail} alt='' />
                                    <Button type='tertiary' size='sm' onClick={() => setUrlThumbnail('')} disabled={urlBusy}>
                                        {t('removeImage')}
                                    </Button>
                                </div>
                            ) : (
                                <div className='thumb-row'>
                                    <TextInput
                                        className='thumb-url-input'
                                        size='sm'
                                        placeholder={t('thumbnailPlaceholder')}
                                        value={urlThumbnail}
                                        onChange={(e) => setUrlThumbnail(e.target.value)}
                                        onKeyPress={handleUrlKeyPress}
                                        disabled={urlBusy}
                                        aria-label={t('thumbnailUrl')}
                                    />
                                    <Button type='default' size='sm' className='thumb-pick-btn' onClick={() => thumbFileRef.current?.click()} disabled={urlBusy}>
                                        {t('chooseImage')}
                                    </Button>
                                    <input
                                        ref={thumbFileRef}
                                        type='file'
                                        accept='image/*'
                                        className='file-input-hidden'
                                        onChange={(e) => { void handleThumbFile(e, 'add') }}
                                    />
                                </div>
                            )}
                            <span className='url-field-hint'>{t('thumbnailHint')}</span>
                            {urlThumbError && <span className='field-error'>{urlThumbError}</span>}
                        </div>

                        {urlError && (
                            <Alert type='error' text={urlError} withIcon className='w-100' />
                        )}
                        {urlNotice && (
                            <Alert type='success' text={urlNotice} withIcon className='w-100' />
                        )}

                        <Button
                            className='add-url-btn w-100'
                            type='primary'
                            onClick={() => { void handleAddFromUrl() }}
                            disabled={urlBusy || !urlInput.trim()}
                        >
                            {urlBusy ? t('checkingService') : t('addBasemap')}
                        </Button>
                    </div>
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('importExport')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('importExport')}
                    aria-expanded={openSections.importExport}
                    aria-controls='section-import-export'
                >
                    <span className='section-title'>{t('importExportConfiguration')}</span>
                    <span className={`section-toggle ${!openSections.importExport ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-import-export'
                    className={`section-content ${openSections.importExport ? 'expanded' : 'collapsed'}`}
                >
                    <CollapsablePanel
                        label={t('exportConfiguration')}
                        type='default'
                        defaultIsOpen={false}
                        className='mb-3'
                    >
                        <div className='import-export-section'>
                            <div className='help-text'>
                                {t('exportYourBasemapConfigurationToXml')}
                            </div>
                            <div className='button-group'>
                                <Button type='primary' onClick={handleExport}>
                                    {t('generateXml')}
                                </Button>
                                <Button type='default' onClick={handleDownloadExport}>
                                    {t('downloadFile')}
                                </Button>
                            </div>
                            {exportXml && (
                                <>
                                    <TextArea
                                        className='xml-textarea mt-2'
                                        value={exportXml}
                                        readOnly
                                    />
                                    <div className='button-group'>
                                        <Button type='tertiary' size='sm' onClick={handleCopyExport}>
                                            {t('copyToClipboard')}
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
                    </CollapsablePanel>

                    <CollapsablePanel
                        label={t('importConfiguration')}
                        type='default'
                        defaultIsOpen={false}
                    >
                        <div className='import-export-section'>
                            <div className='help-text'>
                                {t('importBasemapConfigurationFromXmlThis')}
                            </div>

                            <input
                                ref={fileInputRef}
                                type='file'
                                accept='.xml,application/xml,text/xml'
                                onChange={handleFileImport}
                                className='file-input-hidden'
                            />

                            <div className='button-group mb-2'>
                                <Button
                                    type='default'
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    {t('loadFromFile')}
                                </Button>
                            </div>

                            <Label className='w-100'>
                                {t('orPasteXml')}
                                <TextArea
                                    className='xml-textarea mt-1'
                                    value={importXml}
                                    onChange={(e) => setImportXml(e.target.value)}
                                    placeholder='<?xml version="1.0" encoding="UTF-8"?>
<BasemapGalleryConfig>
  <portalUrl>https://your-portal.com/portal</portalUrl>
  <defaultBasemapId>abc123...</defaultBasemapId>
  <size>md</size>
  <basemaps>
    <basemap>
      <id>item-id-here</id>
      <title>Basemap Title</title>
    </basemap>
  </basemaps>
</BasemapGalleryConfig>'
                                />
                            </Label>

                            {importError && (
                                <Alert type='error' text={importError} className='mt-2' />
                            )}

                            {importSuccess && (
                                <Alert type='success' text={t('configurationImportedSuccessfully')} className='mt-2' />
                            )}

                            <div className='button-group'>
                                <Button
                                    type='primary'
                                    onClick={handleImport}
                                    disabled={!importXml.trim()}
                                >
                                    {t('importConfiguration')}
                                </Button>
                                {importXml && (
                                    <Button
                                        type='tertiary'
                                        onClick={() => {
                                            setImportXml('')
                                            setImportError(null)
                                        }}
                                    >
                                        {t('clear')}
                                    </Button>
                                )}
                            </div>

                            <div className='import-export-help'>
                                {t('noteImportingWillReplaceAllCurrent')}
                            </div>
                        </div>
                    </CollapsablePanel>
                </div>
            </SettingSection>

            <SettingSection className='collapsible-section'>
                <div
                    className='section-header'
                    onClick={() => toggleSection('selectedBasemaps')}
                    role='button'
                    tabIndex={0}
                    onKeyPress={(e) => e.key === 'Enter' && toggleSection('selectedBasemaps')}
                    aria-expanded={openSections.selectedBasemaps}
                    aria-controls='section-selected-basemaps'
                >
                    <span className='section-title'>{t('selectedBasemaps')}</span>
                    <span className={`section-toggle ${!openSections.selectedBasemaps ? 'collapsed' : ''}`}>▼</span>
                </div>
                <div
                    id='section-selected-basemaps'
                    className={`section-content ${openSections.selectedBasemaps ? 'expanded' : 'collapsed'}`}
                >
                    <div className='help-text'>
                        {t('clickToSetTheDefaultBasemap')} {t('useThePencilToEdit')}
                    </div>

                    {editNotice && <Alert type='success' text={editNotice} withIcon className='mb-2' />}

                    {selectedBasemaps.length > 0 ? (
                        <div className='basemap-list-scroll'>
                            {selectedBasemaps.map((item: BasemapItem, index: number) => {
                                const isDefault = defaultBasemapId === item.id
                                return (
                                    <div key={item.id} className='basemap-list-item'>
                                        <div className='basemap-list-item-top'>
                                            <div className='sort-buttons'>
                                                <Button
                                                    className='sort-btn'
                                                    type='tertiary'
                                                    onClick={() => handleMoveUp(index)}
                                                    disabled={index === 0}
                                                    title={t('moveUp')}
                                                    aria-label={t('moveUp')}
                                                >
                                                    ▲
                                                </Button>
                                                <Button
                                                    className='sort-btn'
                                                    type='tertiary'
                                                    onClick={() => handleMoveDown(index)}
                                                    disabled={index === selectedBasemaps.length - 1}
                                                    title={t('moveDown')}
                                                    aria-label={t('moveDown')}
                                                >
                                                    ▼
                                                </Button>
                                            </div>

                                            <Button
                                                className={`default-btn ${isDefault ? 'is-default' : ''}`}
                                                type='tertiary'
                                                onClick={() => handleSetDefault(item.id)}
                                                title={isDefault ? t('defaultBasemap') : t('setAsDefault')}
                                                aria-label={isDefault ? t('defaultBasemap') : t('setAsDefault')}
                                            >
                                                {isDefault ? '★' : '☆'}
                                            </Button>

                                            {item.thumbnailUrl ? (
                                                <img
                                                    src={item.thumbnailUrl}
                                                    alt={item.title}
                                                    className='basemap-thumbnail'
                                                />
                                            ) : (
                                                <div className='basemap-thumbnail-placeholder' />
                                            )}

                                            <Button
                                                className={`edit-btn ${editingId === item.id ? 'is-editing' : ''}`}
                                                type='tertiary'
                                                onClick={() => (editingId === item.id ? cancelEdit() : beginEdit(item))}
                                                title={t('editBasemap')}
                                                aria-label={t('editBasemap')}
                                                aria-pressed={editingId === item.id}
                                            >
                                                ✎
                                            </Button>

                                            <Button
                                                className='remove-btn'
                                                type='tertiary'
                                                onClick={() => handleRemoveBasemap(item.id)}
                                                title={t('removeBasemap')}
                                                aria-label={t('removeBasemap')}
                                            >
                                                ✕
                                            </Button>
                                        </div>

                                        {editingId === item.id && editDraft ? (
                                            <div className='edit-form' onKeyDown={handleEditKeyPress}>
                                                <label className='url-field'>
                                                    <span className='url-field-label'>{t('title')}</span>
                                                    <TextInput
                                                        className='w-100 edit-title-input'
                                                        size='sm'
                                                        value={editDraft.title}
                                                        onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                                                        disabled={editBusy}
                                                    />
                                                </label>
                                                {isUrlBasemap(item) && (
                                                    <>
                                                        <label className='url-field'>
                                                            <span className='url-field-label'>{t('serviceUrl')}</span>
                                                            <TextInput
                                                                className='w-100 edit-url-input'
                                                                size='sm'
                                                                value={editDraft.url}
                                                                onChange={(e) => setEditDraft({ ...editDraft, url: e.target.value })}
                                                                disabled={editBusy}
                                                            />
                                                        </label>
                                                        <label className='url-field'>
                                                            <span className='url-field-label'>{t('layerType')}</span>
                                                            <Select
                                                                className='w-100 edit-type-select'
                                                                value={editDraft.layerType}
                                                                onChange={(e) => setEditDraft({ ...editDraft, layerType: e.target.value as UrlLayerType })}
                                                                size='sm'
                                                                disabled={editBusy}
                                                                aria-label={t('layerType')}
                                                            >
                                                                {LAYER_TYPE_OPTIONS.map(opt => (
                                                                    <Option key={opt.value} value={opt.value}>{opt.label}</Option>
                                                                ))}
                                                            </Select>
                                                        </label>
                                                    </>
                                                )}
                                                <div className='url-field'>
                                                    <span className='url-field-label'>{t('thumbnail')}</span>
                                                    {isDataImageUrl(editDraft.thumbnailUrl) ? (
                                                        <div className='thumb-picked'>
                                                            <img className='thumb-preview' src={editDraft.thumbnailUrl} alt='' />
                                                            <Button type='tertiary' size='sm' onClick={() => setEditDraft({ ...editDraft, thumbnailUrl: '' })} disabled={editBusy}>
                                                                {t('removeImage')}
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <div className='thumb-row'>
                                                            <TextInput
                                                                className='thumb-url-input edit-thumb-input'
                                                                size='sm'
                                                                placeholder={t('thumbnailPlaceholder')}
                                                                value={editDraft.thumbnailUrl}
                                                                onChange={(e) => setEditDraft({ ...editDraft, thumbnailUrl: e.target.value })}
                                                                disabled={editBusy}
                                                                aria-label={t('thumbnailUrl')}
                                                            />
                                                            <Button type='default' size='sm' className='thumb-pick-btn' onClick={() => editThumbFileRef.current?.click()} disabled={editBusy}>
                                                                {t('chooseImage')}
                                                            </Button>
                                                            <input
                                                                ref={editThumbFileRef}
                                                                type='file'
                                                                accept='image/*'
                                                                className='file-input-hidden'
                                                                onChange={(e) => { void handleThumbFile(e, 'edit') }}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                                {editError && <Alert type='error' text={editError} withIcon className='w-100' />}
                                                <div className='edit-actions'>
                                                    <Button type='primary' size='sm' className='edit-save-btn' onClick={() => { void saveEdit() }} disabled={editBusy}>
                                                        {editBusy ? t('checkingService') : t('saveChanges')}
                                                    </Button>
                                                    <Button type='tertiary' size='sm' className='edit-cancel-btn' onClick={cancelEdit} disabled={editBusy}>
                                                        {t('cancel')}
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                        <div className='basemap-info'>
                                            <div className='basemap-title'>
                                                {item.title}
                                                {isDefault && <span className='default-badge'>{t('default')}</span>}
                                            </div>
                                            {isUrlBasemap(item) ? (
                                                <div className='basemap-id'>
                                                    <span className='source-badge'>{t('fromUrl')}</span>
                                                    {layerTypeLabel(item.layerType)}
                                                    <div className='basemap-url'>{item.url}</div>
                                                </div>
                                            ) : (
                                                <div className='basemap-id'>{item.id}</div>
                                            )}
                                        </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        <Alert
                            type='info'
                            text={t('noBasemapsSelectedUseTheBrowse')}
                        />
                    )}
                </div>
            </SettingSection>
            <SettingSection title={t('help')}>
              <SettingRow tag='label' label={t('showHelpGuide')}>
                <Switch
                  checked={props.config?.showHelp !== false}
                  onChange={(evt) => { props.onSettingChange({ id: (props as any).id, config: (props.config as any).set('showHelp', evt.target.checked) }) }}
                  aria-label={t('showTheQuestionMarkButtonThat')}
                />
              </SettingRow>
            </SettingSection>
        </div>
    )
}

export default Setting