import React, { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
    Dimensions,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import {
    ArrowLeft,
    Ban,
    Check,
    BatteryFull,
    BatteryLow,
    BatteryMedium,
    AtSign,
    CalendarClock,
    CalendarDays,
    CalendarSearch,
    Clock,
    ChevronDown,
    CornerDownRight,
    Copy,
    Flag,
    Hourglass,
    ListChecks,
    Plus,
    MoreHorizontal,
    MoreVertical,
    Repeat,
    Share2,
    SlidersHorizontal,
    Tag,
    Trash2,
    X,
} from 'lucide-react-native';
import {
    getTaskEditorTokenMatches,
    type TaskEnergyLevel,
    type TaskPriority,
    type TimeEstimate,
    createDateFormatter,
    formatI18nTemplate,
    getDateFormattingConfig,
    hasTimeComponent,
    parseRRuleString,
    safeParseDate,
    safeParseDueDate,
    type MarkdownSelection,
    type MarkdownToolbarActionId,
    type MarkdownToolbarResult,
    tFallback,
    type Area,
    type Project,
    type Section,
    type TaskEditorFieldId,
    type TaskStatus,
} from '@mindwtr/core';
import type { TaskDraft } from '@mindwtr/core/task-draft';
import type { ShowDatePickerMode } from './TaskEditFieldRenderer.types';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import { useStatusColors } from '@/hooks/use-status-colors';
import { usePriorityColors } from '@/hooks/use-priority-colors';
import { MarkdownFormatToolbar } from '../markdown-format-toolbar';

const STATUS_OPTIONS: TaskStatus[] = ['inbox', 'next', 'waiting', 'someday', 'reference', 'done'];
const SCHEDULE_FIELDS: TaskEditorFieldId[] = ['startTime', 'dueDate', 'reviewAt', 'recurrence'];
const HANDLED_FIELDS = new Set<TaskEditorFieldId>([
    'status', 'project', 'section', 'area', 'contexts', 'tags', 'priority', 'description', 'checklist',
    'timeEstimate', 'energyLevel',
    ...SCHEDULE_FIELDS,
]);

type SheetId = 'status' | 'contexts' | 'schedule' | 'tags' | 'priority' | 'time' | 'energy' | 'more' | 'menu';

type CompactTaskEditFormProps = {
    t: (key: string) => string;
    tc: ThemeColors;
    draft: TaskDraft | null;
    availableFields: TaskEditorFieldId[];
    projects: Project[];
    areas: Area[];
    sections: Section[];
    renderField: (fieldId: TaskEditorFieldId, overrides?: { autoFocusInput?: boolean; hideFieldHeading?: boolean }) => ReactNode;
    titleDraft: string;
    titleInputRef: React.RefObject<TextInput | null>;
    onTitleDraftChange: (text: string) => void;
    onStatusChange: (status: TaskStatus) => void;
    onOpenDestinationPicker: () => void;
    onOpenSectionPicker: () => void;
    onDone: () => void;
    onShare: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    formatDate: (dateStr?: string) => string;
    showDatePicker: string | null;
    pendingStartDate: Date | null;
    pendingDueDate: Date | null;
    getSafePickerDateValue: (dateStr?: string) => Date;
    onDateChange: (event: DateTimePickerEvent, selectedDate?: Date) => void;
    checklistCount: number;
    checklistItems: { id: string; title: string; isCompleted: boolean }[];
    onChecklistChange: (next: { id: string; title: string; isCompleted: boolean }[]) => void;
    onRemoveContext: (token: string) => void;
    onRemoveTag: (token: string) => void;
    applyQuickDate: (mode: 'start' | 'due' | 'review', selectedDate: Date | null) => void;
    setShowDatePicker: (mode: ShowDatePickerMode) => void;
    contextPool: string[];
    tagPool: string[];
    frequentContexts: string[];
    frequentTags: string[];
    formatTimeEstimateLabel: (value: TimeEstimate) => string;
    setDraftField: (field: 'priority' | 'energyLevel' | 'timeEstimate', value: never) => void;
    priorityOptions: TaskPriority[];
    energyLevelOptions: TaskEnergyLevel[];
    timeEstimateOptions: { value: TimeEstimate | ''; label: string }[];
    titleFocused: boolean;
    onTitleFocusChange: (focused: boolean) => void;
    descriptionFormat: {
        focused: boolean;
        selection: MarkdownSelection;
        onSelectionChange: (selection: MarkdownSelection) => void;
        inputRef: React.RefObject<TextInput | null>;
        canUndo: boolean;
        onUndo: () => MarkdownSelection | undefined;
        onApplyAction: (actionId: MarkdownToolbarActionId, selection: MarkdownSelection) => MarkdownToolbarResult | void;
        onInteractionStart: () => void;
    };
};

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
};

const daysFromToday = (value: string | undefined, due: boolean) => {
    if (!value) return null;
    const date = due ? safeParseDueDate(value) : safeParseDate(value);
    if (!date) return null;
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    return Math.round((day - startOfToday().getTime()) / DAY_MS);
};

const formatCompactDate = (value: string, due: boolean, t: (key: string) => string) => {
    const date = due ? safeParseDueDate(value) : safeParseDate(value);
    if (!date) return null;
    const format = createDateFormatter(getDateFormattingConfig());
    const now = new Date();
    const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(date) - startOf(now)) / DAY_MS);
    let day: string;
    if (days === 0) day = tFallback(t, 'quickDate.today', 'Today');
    else if (days === 1) day = tFallback(t, 'quickDate.tomorrow', 'Tomorrow');
    else if (days === -1) day = tFallback(t, 'quickDate.yesterday', 'Yesterday');
    else if (days > 1 && days < 7) day = format(date, 'EEE');
    else if (date.getFullYear() === now.getFullYear()) day = format(date, 'MMM d');
    else day = format(date, 'MMM d, yyyy');
    return hasTimeComponent(value) ? `${day} ${format(date, 'p')}` : day;
};

const splitTokens = (value: string | undefined) => (value ?? '').split(/[\s,]+/).map((token) => token.trim()).filter(Boolean);

function Sheet({
    visible,
    title,
    onClose,
    tc,
    doneLabel,
    children,
}: {
    visible: boolean;
    title: string;
    onClose: () => void;
    tc: ThemeColors;
    doneLabel: string;
    children: ReactNode;
}) {
    const insets = useSafeAreaInsets();
    const [keyboardHeight, setKeyboardHeight] = useState(0);
    useEffect(() => {
        if (!visible || Platform.OS !== 'android') return undefined;
        const show = Keyboard.addListener('keyboardDidShow', (event) => {
            const fromScreenTop = Dimensions.get('screen').height - event.endCoordinates.screenY;
            setKeyboardHeight(Math.max(event.endCoordinates.height, fromScreenTop));
        });
        const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
        return () => {
            show.remove();
            hide.remove();
            setKeyboardHeight(0);
        };
    }, [visible]);
    return (
        <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView
                style={sheetStyles.root}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <Pressable style={sheetStyles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={doneLabel} />
                <View style={[sheetStyles.panel, { backgroundColor: tc.cardBg, borderColor: tc.border, paddingBottom: keyboardHeight > 0 ? 0 : 16 + insets.bottom, marginBottom: keyboardHeight }]}>
                    <View style={[sheetStyles.grabber, { backgroundColor: tc.border }]} />
                    <View style={sheetStyles.header}>
                        <Text style={[sheetStyles.title, { color: tc.text }]} accessibilityRole="header">{title}</Text>
                        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={doneLabel}>
                            <Text style={[sheetStyles.done, { color: tc.tint }]}>{doneLabel}</Text>
                        </Pressable>
                    </View>
                    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[sheetStyles.content, keyboardHeight > 0 && { paddingBottom: 0 }]}>
                        {children}
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const PRIORITY_RANK = { urgent: 'P1', high: 'P2', medium: 'P3', low: 'P4' } as const;

type OptionRow = { value: string; label: string; hint?: string; icon?: ReactNode };

function OptionList({
    options,
    selected,
    onSelect,
    tc,
}: {
    options: OptionRow[];
    selected: string;
    onSelect: (value: string) => void;
    tc: ThemeColors;
}) {
    return (
        <View>
            {options.map((option, index) => {
                const isSelected = option.value === selected;
                return (
                    <Pressable
                        key={option.value || 'none'}
                        onPress={() => onSelect(option.value)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={option.hint ? `${option.label}, ${option.hint}` : option.label}
                        style={({ pressed }) => [
                            styles.optionRow,
                            index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: tc.border },
                            pressed && { backgroundColor: tc.filterBg },
                        ]}
                    >
                        <View style={styles.optionIcon}>{option.icon}</View>
                        <Text style={[styles.optionLabel, { color: tc.text }, isSelected && styles.optionLabelSelected]}>{option.label}</Text>
                        {option.hint ? <Text style={[styles.optionHint, { color: tc.secondaryText }]}>{option.hint}</Text> : null}
                        <View style={styles.optionCheck}>
                            {isSelected ? <Check size={20} color={tc.tint} /> : null}
                        </View>
                    </Pressable>
                );
            })}
        </View>
    );
}

const ENERGY_ICONS = { low: BatteryLow, medium: BatteryMedium, high: BatteryFull } as const;

function TokenSearch({
    prefix,
    selected,
    pool,
    frequent,
    onToggle,
    placeholder,
    tc,
}: {
    prefix: '@' | '#';
    selected: string[];
    pool: string[];
    frequent: string[];
    onToggle: (token: string) => void;
    placeholder: string;
    tc: ThemeColors;
}) {
    const [query, setQuery] = useState('');
    const inputRef = useRef<TextInput>(null);
    useEffect(() => {
        const timer = setTimeout(() => inputRef.current?.focus(), 350);
        return () => clearTimeout(timer);
    }, []);
    const trimmed = query.trim().replace(/^[@#]+/, '');
    const typedToken = trimmed ? `${prefix}${trimmed}` : '';
    const isSelected = (token: string) => selected.some((item) => item.toLowerCase() === token.toLowerCase());
    const suggestions = (trimmed
        ? getTaskEditorTokenMatches(pool, typedToken, prefix, 8)
        : frequent
    ).filter((token) => !isSelected(token));
    const showCreate = Boolean(typedToken)
        && !isSelected(typedToken)
        && !suggestions.some((token) => token.toLowerCase() === typedToken.toLowerCase());
    const add = (token: string) => {
        if (!isSelected(token)) onToggle(token);
        setQuery('');
        setTimeout(() => inputRef.current?.focus(), 250);
    };
    const tokenChip = (key: string, label: string, onPress: () => void, trailing?: ReactNode, accent = false) => (
        <Pressable
            key={key}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={[styles.chip, { backgroundColor: accent ? tc.tint : tc.inputBg, borderColor: accent ? tc.tint : tc.border }]}
        >
            <Text numberOfLines={1} style={[styles.chipText, { color: accent ? tc.onTint : tc.text }]}>{label}</Text>
            {trailing}
        </Pressable>
    );
    return (
        <View style={styles.tokenSearch}>
            {selected.length > 0 ? (
                <View style={styles.tokenWrap}>
                    {selected.map((token) => tokenChip(`selected-${token}`, token, () => onToggle(token), <X size={14} color={tc.onTint} />, true))}
                </View>
            ) : null}
            <TextInput
                ref={inputRef}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => {
                    const first = suggestions[0];
                    if (first && trimmed) add(first);
                    else if (showCreate) add(typedToken);
                }}
                blurOnSubmit={false}
                submitBehavior="submit"
                returnKeyType="next"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={placeholder}
                placeholderTextColor={tc.secondaryText}
                style={[styles.tokenInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
                accessibilityLabel={placeholder}
            />
            <View style={styles.tokenWrap}>
                {suggestions.map((token) => tokenChip(`suggest-${token}`, token, () => add(token)))}
                {showCreate ? tokenChip('create', typedToken, () => add(typedToken), <Plus size={14} color={tc.tint} />) : null}
            </View>
        </View>
    );
}

export function CompactTaskEditForm(props: CompactTaskEditFormProps) {
    const {
        t,
        tc,
        draft,
        availableFields,
        projects,
        areas,
        sections,
        renderField,
        titleDraft,
        titleInputRef,
        onTitleDraftChange,
        onStatusChange,
        onOpenDestinationPicker,
        onOpenSectionPicker,
        onDone,
        formatDate,
        showDatePicker,
    } = props;
    const [sheet, setSheetState] = useState<SheetId | null>(null);
    const [formatOpen, setFormatOpen] = useState(false);
    const [customTime, setCustomTime] = useState(false);
    const [scheduleAdvanced, setScheduleAdvanced] = useState(false);
    const statusBeforeDoneRef = useRef<TaskStatus>('next');
    const [checklistVisible, setChecklistVisible] = useState(props.checklistCount > 0);
    useEffect(() => {
        if (props.checklistCount > 0) setChecklistVisible(true);
    }, [props.checklistCount]);
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const [checklistEditing, setChecklistEditing] = useState(false);
    useEffect(() => {
        if (checklistVisible && props.checklistItems.length === 0) setChecklistEditing(true);
    }, [checklistVisible, props.checklistItems.length]);
    const { titleFocused, onTitleFocusChange, descriptionFormat } = props;
    const setSheet = (next: SheetId | null) => {
        if (next) Keyboard.dismiss();
        setSheetState(next);
    };
    useEffect(() => {
        const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
        const hide = Keyboard.addListener('keyboardDidHide', () => {
            setKeyboardVisible(false);
            setChecklistEditing(false);
            TextInput.State.currentlyFocusedInput()?.blur();
        });
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);
    const statusColors = useStatusColors();
    const priorityColors = usePriorityColors();
    const closeSheet = () => {
        setSheet(null);
        setCustomTime(false);
        setScheduleAdvanced(false);
    };
    const doneLabel = tFallback(t, 'common.done', 'Done');
    const has = (fieldId: TaskEditorFieldId) => availableFields.includes(fieldId);

    const project = draft?.projectId ? projects.find((item) => item.id === draft.projectId) : undefined;
    const areaId = draft?.areaId || project?.areaId;
    const area = areaId ? areas.find((item) => item.id === areaId) : undefined;
    const section = draft?.sectionId ? sections.find((item) => item.id === draft.sectionId) : undefined;
    const status = draft?.status ?? 'inbox';
    const currentStatusColors = statusColors[status];
    const contexts = splitTokens(draft?.contexts);
    const tags = splitTokens(draft?.tags);
    const priority = draft?.priority || '';
    const timeEstimate = draft?.timeEstimate || '';
    const energyLevel = draft?.energyLevel || '';
    const EnergyIcon = energyLevel ? ENERGY_ICONS[energyLevel] ?? BatteryMedium : BatteryMedium;
    const waitingFor = status === 'waiting' ? draft?.assignedTo?.trim() : '';

    const destinationLabel = project?.title
        ?? area?.name
        ?? tFallback(t, 'taskEdit.compact.noArea', 'No area');
    const destinationColor = project?.color ?? area?.color ?? tc.secondaryText;

    const scheduleParts = useMemo(() => {
        const parts: { key: string; label: string; value: string }[] = [];
        const add = (key: string, label: string, value: string | undefined, due = false) => {
            if (!value) return;
            parts.push({ key, label, value: formatCompactDate(value, due, t) ?? formatDate(value) });
        };
        add('start', tFallback(t, 'common.start', 'Start'), draft?.startTime);
        add('due', tFallback(t, 'taskEdit.compact.due', 'Due'), draft?.dueDate, true);
        add('review', tFallback(t, 'taskEdit.compact.review', 'Review'), draft?.reviewAt);
        return parts;
    }, [draft?.dueDate, draft?.reviewAt, draft?.startTime, formatDate, t]);
    const hasRecurrence = Boolean(draft?.recurrence || draft?.recurrenceRRule);

    const moreFields = availableFields.filter((fieldId) => !HANDLED_FIELDS.has(fieldId));

    const chip = (
        key: string,
        label: string,
        onPress: () => void,
        options: { color?: string; icon?: ReactNode; trailing?: ReactNode; muted?: boolean; wide?: boolean; round?: boolean; prefix?: string; accent?: boolean; accessibilityLabel?: string } = {},
    ) => (
        <Pressable
            key={key}
            onPress={onPress}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={options.accessibilityLabel ?? label}
            style={[styles.chip, options.wide && styles.chipWide, options.round && styles.chipRound, { backgroundColor: tc.inputBg, borderColor: tc.border }]}
        >
            {options.icon}
            {options.color ? <View style={[styles.dot, { backgroundColor: options.color }]} /> : null}
            {options.prefix ? <Text style={[styles.chipPrefix, { color: tc.secondaryText }]}>{options.prefix}</Text> : null}
            {options.round ? null : <Text
                numberOfLines={1}
                style={[styles.chipText, { color: options.muted ? tc.secondaryText : options.accent ? tc.tint : tc.text }]}
            >
                {label}
            </Text>}
            {options.trailing}
        </Pressable>
    );

    const railRow = (key: string, icon: ReactNode, children: ReactNode, onPress?: () => void) => (
        <View key={key} style={styles.railRow}>
            <Pressable
                onPress={onPress}
                disabled={!onPress}
                style={styles.railIcon}
                accessible={false}
                importantForAccessibility="no"
            >
                {icon}
            </Pressable>
            <View style={styles.railContent}>{children}</View>
        </View>
    );

    const toolbarButton = (key: SheetId, label: string, icon: ReactNode, value?: string, valueColor?: string) => (
        <Pressable
            key={key}
            onPress={() => setSheet(key)}
            hitSlop={8}
            style={[styles.toolbarButton, value ? styles.toolbarButtonWithValue : null]}
            accessibilityRole="button"
            accessibilityLabel={value ? `${label}: ${value}` : label}
        >
            {icon}
            {value ? <Text style={[styles.toolbarValue, { color: valueColor ?? tc.tint }]} numberOfLines={1}>{value}</Text> : null}
        </Pressable>
    );

    const menuRow = (key: string, label: string, icon: ReactNode, onPress: () => void, color = tc.text) => (
        <Pressable
            key={key}
            onPress={() => {
                closeSheet();
                onPress();
            }}
            style={[styles.menuRow, { borderColor: tc.border }]}
            accessibilityRole="button"
            accessibilityLabel={label}
        >
            {icon}
            <Text style={[styles.menuRowText, { color }]}>{label}</Text>
        </Pressable>
    );

    const toolButtons = (
        <>
            {has('timeEstimate') ? toolbarButton('time', tFallback(t, 'taskEdit.timeEstimateLabel', 'Time estimate'), <Hourglass size={22} color={timeEstimate ? tc.tint : tc.secondaryText} />, timeEstimate ? props.formatTimeEstimateLabel(timeEstimate) : undefined) : null}
            {has('energyLevel') ? toolbarButton('energy', tFallback(t, 'taskEdit.energyLevel', 'Energy level'), <EnergyIcon size={22} color={energyLevel ? tc.tint : tc.secondaryText} />) : null}
            {has('priority') ? toolbarButton('priority', priority ? `${t('taskEdit.priorityLabel')}: ${t(`priority.${priority}`)}` : t('taskEdit.priorityLabel'), <Flag size={22} color={priority ? priorityColors[priority] : tc.secondaryText} fill={priority ? priorityColors[priority] : 'transparent'} />, priority ? PRIORITY_RANK[priority] : undefined, priority ? priorityColors[priority] : undefined) : null}
            {has('tags') ? toolbarButton('tags', t('taskEdit.tagsLabel'), <Tag size={22} color={tags.length ? tc.tint : tc.secondaryText} />) : null}
            {has('checklist') ? (
                <Pressable
                    key="checklist"
                    onPress={() => setChecklistVisible((visible) => !visible)}
                    hitSlop={8}
                    style={styles.toolbarButton}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: checklistVisible }}
                    accessibilityLabel={t('taskEdit.checklist')}
                >
                    <ListChecks size={22} color={checklistVisible ? tc.tint : tc.secondaryText} />
                </Pressable>
            ) : null}
            {moreFields.length > 0 ? toolbarButton('more', tFallback(t, 'common.more', 'More'), <MoreHorizontal size={22} color={tc.secondaryText} />) : null}
        </>
    );

    return (
        <View style={styles.root}>
            <View style={styles.topBar}>
                <Pressable
                    onPress={onDone}
                    hitSlop={10}
                    style={styles.iconButton}
                    accessibilityRole="button"
                    accessibilityLabel={doneLabel}
                >
                    <ArrowLeft size={22} color={tc.text} />
                </Pressable>
                <View style={styles.destinationGroup}>
                    {chip('destination', destinationLabel, onOpenDestinationPicker, {
                        color: destinationColor,
                        muted: !project && !area,
                        wide: true,
                        trailing: <ChevronDown size={16} color={tc.secondaryText} />,
                    })}
                </View>
                <Pressable
                    onPress={() => setSheet('status')}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={t('taskStatus.changeStatus')}
                    style={[styles.statusPill, { backgroundColor: currentStatusColors.bg, borderColor: currentStatusColors.border }]}
                >
                    <Text style={[styles.statusText, { color: currentStatusColors.text }]} numberOfLines={1}>
                        {waitingFor ? `${t(`status.${status}`)} · ${waitingFor}` : t(`status.${status}`)}
                    </Text>
                </Pressable>
                <Pressable
                    onPress={() => setSheet('menu')}
                    hitSlop={10}
                    style={styles.iconButton}
                    accessibilityRole="button"
                    accessibilityLabel={tFallback(t, 'common.more', 'More')}
                >
                    <MoreVertical size={20} color={tc.text} />
                </Pressable>
            </View>

            <View style={styles.metaRows}>
                {project && has('section') ? railRow(
                    'section',
                    <CornerDownRight size={18} color={tc.secondaryText} />,
                    chip(
                        'section',
                        section?.title ?? tFallback(t, 'taskEdit.compact.noSection', 'No section'),
                        onOpenSectionPicker,
                        { muted: !section, wide: true, trailing: <ChevronDown size={16} color={tc.secondaryText} /> },
                    ),
                    onOpenSectionPicker,
                ) : null}
                {has('contexts') ? railRow(
                    'contexts',
                    <AtSign size={18} color={contexts.length > 0 ? tc.tint : tc.secondaryText} />,
                    <>
                        {contexts.map((context) => chip(context, context, () => props.onRemoveContext(context), {
                            trailing: <X size={14} color={tc.secondaryText} />,
                            accessibilityLabel: formatI18nTemplate(tFallback(t, 'taskEdit.compact.removeToken', 'Remove {token}'), { token: context }),
                        }))}
                        {contexts.length > 0
                            ? chip('add-context', tFallback(t, 'taskEdit.compact.addContext', '@context'), () => setSheet('contexts'), {
                                icon: <Plus size={18} color={tc.secondaryText} />,
                                round: true,
                            })
                            : chip('add-context', tFallback(t, 'taskEdit.compact.addContext', '@context'), () => setSheet('contexts'), { muted: true })}
                    </>,
                    () => setSheet('contexts'),
                ) : null}
                {railRow(
                    'schedule',
                    <CalendarDays size={18} color={scheduleParts.length > 0 ? tc.tint : tc.secondaryText} />,
                    <>
                        {scheduleParts.length === 0
                            ? chip('schedule-empty', tFallback(t, 'taskEdit.schedulingLabel', 'Scheduling'), () => setSheet('schedule'), { muted: true })
                            : scheduleParts.map((part) => chip(`schedule-${part.key}`, part.value, () => setSheet('schedule'), { prefix: part.label, accent: true }))}
                        {hasRecurrence ? chip('schedule-repeat', '', () => setSheet('schedule'), { icon: <Repeat size={15} color={tc.tint} /> }) : null}
                    </>,
                    () => setSheet('schedule'),
                )}
            </View>

            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
                <View style={styles.titleRow}>
                <Pressable
                    onPress={() => {
                        if (status === 'done') {
                            onStatusChange(statusBeforeDoneRef.current === 'done' ? 'next' : statusBeforeDoneRef.current);
                            return;
                        }
                        statusBeforeDoneRef.current = status;
                        onStatusChange('done');
                    }}
                    hitSlop={10}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: status === 'done' }}
                    accessibilityLabel={t('status.done')}
                    style={[
                        styles.doneBox,
                        { borderColor: status === 'done' ? statusColors.done.text : tc.secondaryText },
                        status === 'done' && { backgroundColor: statusColors.done.text },
                    ]}
                >
                    {status === 'done' ? <Check size={18} color={tc.bg} strokeWidth={3} /> : null}
                </Pressable>
                <TextInput
                    ref={titleInputRef}
                    value={titleDraft}
                    onChangeText={onTitleDraftChange}
                    placeholder={t('taskEdit.titleLabel')}
                    placeholderTextColor={tc.secondaryText}
                    style={[
                        styles.titleInput,
                        { color: status === 'done' ? tc.secondaryText : tc.text },
                        status === 'done' && styles.titleDone,
                    ]}
                    onFocus={() => onTitleFocusChange(true)}
                    onBlur={() => onTitleFocusChange(false)}
                    multiline
                    accessibilityLabel={t('taskEdit.titleLabel')}
                />
                </View>
                {has('description') ? renderField('description') : null}
                {has('checklist') && checklistVisible ? (
                    checklistEditing || props.checklistItems.length === 0 ? (
                        <View>
                            {renderField('checklist', { hideFieldHeading: true })}
                            {props.checklistItems.length > 0 ? (
                                <Pressable onPress={() => setChecklistEditing(false)} accessibilityRole="button" style={styles.checklistDone} hitSlop={8}>
                                    <Text style={{ color: tc.tint, fontSize: 15, fontWeight: '600' }}>{doneLabel}</Text>
                                </Pressable>
                            ) : null}
                        </View>
                    ) : (
                        <View style={styles.checklistView}>
                            {props.checklistItems.map((item, index) => (
                                <View key={item.id || index} style={styles.checklistViewRow}>
                                    <Pressable
                                        onPress={() => props.onChecklistChange(props.checklistItems.map((entry, entryIndex) => (
                                            entryIndex === index ? { ...entry, isCompleted: !entry.isCompleted } : entry
                                        )))}
                                        hitSlop={8}
                                        accessibilityRole="checkbox"
                                        accessibilityState={{ checked: item.isCompleted }}
                                        accessibilityLabel={item.title}
                                        style={[
                                            styles.checklistViewBox,
                                            { borderColor: item.isCompleted ? tc.tint : tc.secondaryText },
                                            item.isCompleted && { backgroundColor: tc.tint },
                                        ]}
                                    >
                                        {item.isCompleted ? <Check size={14} color={tc.onTint} strokeWidth={3} /> : null}
                                    </Pressable>
                                    <Pressable
                                        onPress={() => setChecklistEditing(true)}
                                        style={{ flex: 1 }}
                                        accessibilityRole="button"
                                        accessibilityHint={tFallback(t, 'common.edit', 'Edit')}
                                    >
                                        <Text style={[
                                            styles.checklistViewText,
                                            { color: item.isCompleted ? tc.secondaryText : tc.text },
                                            item.isCompleted && styles.titleDone,
                                        ]}>
                                            {item.title}
                                        </Text>
                                    </Pressable>
                                </View>
                            ))}
                        </View>
                    )
                ) : null}
                {tags.length > 0 ? (
                    <View style={styles.tagRow}>
                        {tags.map((tag) => chip(tag, tag.replace(/^#/, ''), () => props.onRemoveTag(tag), {
                            icon: <Tag size={12} color={tc.secondaryText} />,
                            trailing: <X size={14} color={tc.secondaryText} />,
                            accessibilityLabel: formatI18nTemplate(tFallback(t, 'taskEdit.compact.removeToken', 'Remove {token}'), { token: tag }),
                        }))}
                    </View>
                ) : null}
            </ScrollView>

            {keyboardVisible ? null : (
                <View style={[styles.toolbar, { borderColor: tc.border, backgroundColor: tc.bg }]}>
                    {toolButtons}
                </View>
            )}
            <MarkdownFormatToolbar
                visible={sheet === null && (titleFocused || descriptionFormat.focused)}
                selection={descriptionFormat.selection}
                onSelectionChange={descriptionFormat.onSelectionChange}
                inputRef={descriptionFormat.focused ? descriptionFormat.inputRef : titleInputRef}
                t={t}
                tc={tc}
                canUndo={descriptionFormat.canUndo}
                onUndo={descriptionFormat.onUndo}
                onApplyAction={descriptionFormat.onApplyAction}
                onInteractionStart={descriptionFormat.onInteractionStart}
                leadingContent={toolButtons}
                formatToggle={descriptionFormat.focused ? {
                    open: formatOpen,
                    onToggle: () => setFormatOpen((open) => !open),
                    label: tFallback(t, 'taskEdit.compact.formatting', 'Formatting'),
                } : undefined}
            />

            <Sheet visible={sheet === 'status'} title={t('taskStatus.changeStatus')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                <OptionList
                    tc={tc}
                    selected={status}
                    onSelect={(value) => {
                        closeSheet();
                        onStatusChange(value as TaskStatus);
                    }}
                    options={STATUS_OPTIONS.map((option) => ({
                        value: option,
                        label: t(`status.${option}`),
                        icon: <View style={[styles.statusDot, { backgroundColor: statusColors[option].text }]} />,
                    }))}
                />
            </Sheet>
            <Sheet visible={sheet === 'contexts'} title={t('taskEdit.contextsLabel')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                <TokenSearch
                    prefix="@"
                    selected={contexts}
                    pool={props.contextPool}
                    frequent={props.frequentContexts}
                    onToggle={props.onRemoveContext}
                    placeholder={tFallback(t, 'taskEdit.compact.searchContexts', 'Search or add a context')}
                    tc={tc}
                />
            </Sheet>
            <Sheet visible={sheet === 'schedule'} title={tFallback(t, 'taskEdit.schedulingLabel', 'Scheduling')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                {scheduleAdvanced ? SCHEDULE_FIELDS.filter(has).map((fieldId) => (
                    <React.Fragment key={fieldId}>{renderField(fieldId)}</React.Fragment>
                )) : (
                    <View style={styles.scheduleSheet}>
                        {([
                            { mode: 'start', field: 'startTime', value: draft?.startTime, label: tFallback(t, 'common.start', 'Start'), Icon: CalendarClock, due: false },
                            { mode: 'due', field: 'dueDate', value: draft?.dueDate, label: tFallback(t, 'taskEdit.compact.due', 'Due'), Icon: CalendarDays, due: true },
                            { mode: 'review', field: 'reviewAt', value: draft?.reviewAt, label: tFallback(t, 'taskEdit.compact.review', 'Review'), Icon: CalendarSearch, due: false },
                        ] as const).filter((row) => has(row.field)).map((row) => {
                            const offset = daysFromToday(row.value, row.due);
                            const valueText = row.value ? formatCompactDate(row.value, row.due, t) ?? formatDate(row.value) : null;
                            const timed = hasTimeComponent(row.value);
                            const quick = (key: string, label: string, onPress: () => void, selected = false, icon?: ReactNode, iconOnly = false) => (
                                <Pressable
                                    key={key}
                                    onPress={onPress}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected }}
                                    accessibilityLabel={`${row.label}: ${label}`}
                                    style={[styles.quickChip, { backgroundColor: selected ? tc.tint : tc.inputBg, borderColor: selected ? tc.tint : tc.border }]}
                                >
                                    {icon}
                                    {iconOnly ? null : <Text style={[styles.quickChipText, { color: selected ? tc.onTint : tc.text }]}>{label}</Text>}
                                </Pressable>
                            );
                            return (
                                <View key={row.mode} style={styles.scheduleBlock}>
                                    <View style={styles.scheduleHeader}>
                                        <row.Icon size={20} color={row.value ? tc.tint : tc.secondaryText} />
                                        <Text style={[styles.scheduleTitle, { color: tc.text }]}>{row.label}</Text>
                                        <Text style={[styles.scheduleCurrent, { color: row.value ? tc.tint : tc.secondaryText }]} numberOfLines={1}>
                                            {valueText ?? ''}
                                        </Text>
                                        {row.value ? (
                                            <Pressable
                                                onPress={() => props.applyQuickDate(row.mode, null)}
                                                hitSlop={10}
                                                accessibilityRole="button"
                                                accessibilityLabel={formatI18nTemplate(tFallback(t, 'taskEdit.compact.removeToken', 'Remove {token}'), { token: row.label })}
                                            >
                                                <X size={18} color={tc.secondaryText} />
                                            </Pressable>
                                        ) : null}
                                    </View>
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.quickRow}>
                                        {quick('today', tFallback(t, 'quickDate.today', 'Today'), () => props.applyQuickDate(row.mode, startOfToday()), offset === 0)}
                                        {quick('tomorrow', tFallback(t, 'quickDate.tomorrow', 'Tomorrow'), () => props.applyQuickDate(row.mode, new Date(startOfToday().getTime() + DAY_MS)), offset === 1)}
                                        {quick('week', tFallback(t, 'quickDate.nextWeek', 'Next week'), () => props.applyQuickDate(row.mode, new Date(startOfToday().getTime() + 7 * DAY_MS)), offset === 7)}
                                        {quick('pick', tFallback(t, 'taskEdit.compact.pickDate', 'Pick date'), () => props.setShowDatePicker(row.mode), false, <CalendarDays size={18} color={tc.text} />, true)}
                                        {row.value ? quick('time', timed ? tFallback(t, 'taskEdit.compact.changeTime', 'Change time') : tFallback(t, 'taskEdit.compact.addTime', 'Add time'), () => props.setShowDatePicker(`${row.mode}-time` as ShowDatePickerMode), false, <Clock size={18} color={timed ? tc.tint : tc.text} />, true) : null}
                                    </ScrollView>
                                </View>
                            );
                        })}
                        {has('recurrence') ? (
                            <View style={styles.scheduleBlock}>
                                <View style={styles.scheduleHeader}>
                                    <Repeat size={20} color={hasRecurrence ? tc.tint : tc.secondaryText} />
                                    <Text style={[styles.scheduleTitle, { color: tc.text }]}>{tFallback(t, 'taskEdit.compact.repeat', 'Repeat')}</Text>
                                </View>
                                {renderField('recurrence', { hideFieldHeading: true })}
                            </View>
                        ) : null}
                        <Pressable
                            onPress={() => setScheduleAdvanced(true)}
                            accessibilityRole="button"
                            style={styles.scheduleMore}
                        >
                            <SlidersHorizontal size={18} color={tc.secondaryText} />
                            <Text style={[styles.scheduleMoreText, { color: tc.secondaryText }]}>
                                {tFallback(t, 'taskEdit.compact.allScheduleOptions', 'Reminders and more options')}
                            </Text>
                        </Pressable>
                    </View>
                )}
            </Sheet>
            <Sheet visible={sheet === 'tags'} title={t('taskEdit.tagsLabel')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                <TokenSearch
                    prefix="#"
                    selected={tags}
                    pool={props.tagPool}
                    frequent={props.frequentTags}
                    onToggle={props.onRemoveTag}
                    placeholder={tFallback(t, 'taskEdit.compact.searchTags', 'Search or add a tag')}
                    tc={tc}
                />
            </Sheet>
            <Sheet visible={sheet === 'priority'} title={t('taskEdit.priorityLabel')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                <OptionList
                    tc={tc}
                    selected={priority}
                    onSelect={(value) => {
                        closeSheet();
                        props.setDraftField('priority', value as never);
                    }}
                    options={[
                        { value: '', label: t('common.none'), icon: <Ban size={18} color={tc.secondaryText} /> },
                        ...[...props.priorityOptions].reverse().map((option) => ({
                            value: option,
                            label: t(`priority.${option}`),
                            hint: PRIORITY_RANK[option],
                            icon: <Flag size={20} color={priorityColors[option]} fill={priorityColors[option]} />,
                        })),
                    ]}
                />
            </Sheet>
            <Sheet visible={sheet === 'time'} title={tFallback(t, 'taskEdit.timeEstimateLabel', 'Time estimate')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                {customTime ? renderField('timeEstimate', { hideFieldHeading: true }) : (
                    <OptionList
                        tc={tc}
                        selected={timeEstimate}
                        onSelect={(value) => {
                            if (value === '__custom') {
                                setCustomTime(true);
                                return;
                            }
                            closeSheet();
                            props.setDraftField('timeEstimate', value as never);
                        }}
                        options={[
                            ...props.timeEstimateOptions.map((option) => ({
                                value: option.value,
                                label: option.value ? option.label : t('common.none'),
                                icon: option.value ? <Hourglass size={18} color={tc.tint} /> : <Ban size={18} color={tc.secondaryText} />,
                            })),
                            { value: '__custom', label: tFallback(t, 'taskEdit.compact.customTime', 'Custom\u2026'), icon: <Plus size={18} color={tc.secondaryText} /> },
                        ]}
                    />
                )}
            </Sheet>
            <Sheet visible={sheet === 'energy'} title={tFallback(t, 'taskEdit.energyLevel', 'Energy level')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                <OptionList
                    tc={tc}
                    selected={energyLevel}
                    onSelect={(value) => {
                        closeSheet();
                        props.setDraftField('energyLevel', value as never);
                    }}
                    options={[
                        { value: '', label: t('common.none'), icon: <Ban size={18} color={tc.secondaryText} /> },
                        ...props.energyLevelOptions.map((option) => {
                            const Icon = ENERGY_ICONS[option] ?? BatteryMedium;
                            return { value: option, label: t(`energyLevel.${option}`), icon: <Icon size={20} color={tc.tint} /> };
                        }),
                    ]}
                />
            </Sheet>
            <Sheet visible={sheet === 'more'} title={tFallback(t, 'common.more', 'More')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                {moreFields.map((fieldId) => (
                    <React.Fragment key={fieldId}>{renderField(fieldId)}</React.Fragment>
                ))}
            </Sheet>
            <Sheet visible={sheet === 'menu'} title={tFallback(t, 'common.more', 'More')} onClose={closeSheet} tc={tc} doneLabel={doneLabel}>
                {menuRow('share', t('common.share'), <Share2 size={18} color={tc.text} />, props.onShare)}
                {menuRow('duplicate', t('taskEdit.duplicateTask'), <Copy size={18} color={tc.text} />, props.onDuplicate)}
                {menuRow('delete', t('common.delete'), <Trash2 size={18} color={tc.danger} />, props.onDelete, tc.danger)}
                {menuRow('close', doneLabel, <X size={18} color={tc.secondaryText} />, () => {})}
            </Sheet>

            {showDatePicker && Platform.OS === 'android' ? (
                <DateTimePicker
                    value={(() => {
                        const { draft: d, pendingStartDate, pendingDueDate, getSafePickerDateValue } = props;
                        if (showDatePicker === 'start') return getSafePickerDateValue(d?.startTime);
                        if (showDatePicker === 'start-time') return pendingStartDate ?? getSafePickerDateValue(d?.startTime);
                        if (showDatePicker === 'review' || showDatePicker === 'review-time') return getSafePickerDateValue(d?.reviewAt);
                        if (showDatePicker === 'recurrence-end') {
                            return getSafePickerDateValue(parseRRuleString(d?.recurrenceRRule ?? '').until);
                        }
                        if (showDatePicker === 'due-time') return pendingDueDate ?? getSafePickerDateValue(d?.dueDate);
                        return getSafePickerDateValue(d?.dueDate);
                    })()}
                    mode={showDatePicker === 'start-time' || showDatePicker === 'due-time' || showDatePicker === 'review-time' ? 'time' : 'date'}
                    display="default"
                    onChange={props.onDateChange}
                />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingTop: 6,
        paddingBottom: 8,
        gap: 6,
    },
    iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    destinationGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        maxWidth: 190,
        minHeight: 38,
        flexShrink: 1,
    },
    chipWide: { maxWidth: '100%' },
    chipRound: { width: 38, height: 38, paddingHorizontal: 0, paddingVertical: 0, justifyContent: 'center' },
    chipPrefix: { fontSize: 13, fontWeight: '500' },
    chipText: { fontSize: 15, fontWeight: '500', flexShrink: 1 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    statusPill: {
        maxWidth: 170,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 18,
        borderWidth: 1,
    },
    statusText: { fontSize: 15, fontWeight: '600' },
    metaRows: { paddingHorizontal: 8, gap: 8, paddingBottom: 6 },
    railRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, minHeight: 38 },
    railIcon: { width: 36, height: 38, alignItems: 'center', justifyContent: 'center' },
    railContent: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0 },
    body: { flex: 1 },
    bodyContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 40, gap: 4 },
    checklistView: { gap: 2, paddingVertical: 4 },
    checklistViewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
    checklistViewBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    checklistViewText: { fontSize: 16, lineHeight: 22 },
    checklistDone: { alignSelf: 'flex-end', paddingVertical: 6 },
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    doneBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
    titleInput: { flex: 1, fontSize: 22, fontWeight: '700', paddingVertical: 6, paddingHorizontal: 0 },
    titleDone: { textDecorationLine: 'line-through' },
    tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
    toolbar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    toolbarButtonWithValue: { width: undefined, flexDirection: 'row', gap: 4, paddingHorizontal: 8 },
    toolbarValue: { fontSize: 13, fontWeight: '600' },
    tokenSearch: { gap: 12, paddingBottom: 16 },
    scheduleSheet: { gap: 18, paddingBottom: 4 },
    scheduleBlock: { gap: 10 },
    scheduleHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    scheduleTitle: { fontSize: 16, fontWeight: '600', width: 64 },
    scheduleCurrent: { flex: 1, fontSize: 15, fontWeight: '500' },
    quickRow: { gap: 6, paddingLeft: 32 },
    quickChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
    quickChipText: { fontSize: 14, fontWeight: '500' },
    scheduleMore: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    scheduleMoreText: { fontSize: 15 },
    tokenWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tokenInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
    toolbarButton: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
    optionRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12, paddingHorizontal: 4 },
    optionIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
    optionLabel: { flex: 1, fontSize: 16 },
    optionLabelSelected: { fontWeight: '600' },
    optionHint: { fontSize: 14, fontWeight: '600' },
    optionCheck: { width: 24, alignItems: 'flex-end' },
    statusDot: { width: 12, height: 12, borderRadius: 6 },
    statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    statusOption: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
    statusOptionText: { fontSize: 14, fontWeight: '600' },
    menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
    menuRowText: { fontSize: 15 },
});

const sheetStyles = StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
    panel: {
        maxHeight: '80%',
        borderTopLeftRadius: 18,
        borderTopRightRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        paddingBottom: 16,
    },
    grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 8 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    title: { fontSize: 16, fontWeight: '700' },
    done: { fontSize: 15, fontWeight: '600' },
    content: { paddingHorizontal: 16, paddingBottom: 12 },
});
