import { t, type Language } from 'localisation/translations';
import {
  LockKeyhole,
  LockOpen,
  MapPinned,
  MessageSquare,
  Search,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import { useMemo, useRef } from 'react';
import {
  ReactTags,
  type InputRendererProps,
  type OptionRendererProps,
  type ReactTagsAPI,
  type TagRendererProps,
} from 'react-tag-autocomplete';
import Datepicker, { type DateValueType } from 'react-tailwindcss-datepicker';
import { Label } from './components/ui';
import { getApp, setApp, useApp, useSettings } from './store';
import { allFilters, decodeFilter } from './videos';

const icon = { height: 15, width: 25, color: 'white' };

const ICONS = {
  win: <ThumbsUp {...icon} fill="white" />,
  loss: <ThumbsDown {...icon} fill="white" />,
  starred: <LockKeyhole {...icon} />,
  notStarred: <LockOpen {...icon} />,
  tagged: <MessageSquare {...icon} fill="white" />,
  map: <MapPinned {...icon} />,
  '': null,
};

const TEXT = 'flex items-center font-sans font-bold text-[12px] truncate gap-1';

const FilterOption = ({
  classNames,
  option,
  ...props
}: OptionRendererProps) => {
  // Nothing found.
  if (option.disabled) return <></>;
  const filter = decodeFilter(option.value);
  return (
    <div
      className={`${classNames.option} ${option.active ? 'is-active' : ''}`}
      {...props}
    >
      <div className={TEXT}>
        {ICONS[filter.icon]}
        {option.label}
      </div>
    </div>
  );
};

const FilterTag = ({ classNames, tag, ...props }: TagRendererProps) => {
  const filter = decodeFilter(tag.value);
  return (
    <button
      type="button"
      className={`flex items-center ${classNames.tag}`}
      style={{ backgroundColor: filter.color }}
      {...props}
    >
      <div className={TEXT}>
        {ICONS[filter.icon]}
        {tag.label}
      </div>
      <X size={20} className="ml-1" />
    </button>
  );
};

const CLASSES = {
  root: 'relative flex items-center cursor-text w-full h-[38px] rounded-md border border-background bg-card text-sm text-foreground-lighter',
  rootIsActive: 'is-active',
  rootIsDisabled: 'is-disabled',
  rootIsInvalid: 'is-invalid',
  label: 'react-tags__label',
  tagList: 'flex items-center',
  tagListItem: 'react-tags__list-item inline-flex items-center',
  tag: 'h-8 p-1 px-2 mx-1 rounded-md text-white text-sm',
  tagName: 'react-tags__tag-name',
  comboBox: 'react-tags__combobox',
  input: 'react-tags__combobox-input mx-2 placeholder:text-foreground',
  listBox:
    'react-tags__listbox bg-card rounded-md border border-background scrollbar-thin',
  option: 'react-tags__listbox-option',
  optionIsActive: 'is-active',
  highlight: 'react-tags__listbox-option-highlight',
};

export const SearchBar = ({ videos }: { videos: RendererVideo[] }) => {
  const { tags } = useApp();
  const tagInput = useRef<ReactTagsAPI>(null);
  // Only what the videos left can still be filtered by.
  const suggestions = useMemo(() => {
    const used = tags.map((tag) => tag.value);
    return allFilters(videos).filter((f) => !used.includes(f.value));
  }, [videos, tags]);

  const renderInput = ({
    classNames,
    inputWidth,
    ...props
  }: InputRendererProps) => (
    <div className="flex items-center mx-3">
      <Search size={15} />
      <input
        className={classNames.input}
        style={{ width: inputWidth }}
        {...props}
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            event.preventDefault();
            tagInput.current?.select();
          }
          props.onKeyDown?.(event);
        }}
      />
    </div>
  );

  return (
    <div onKeyDown={(event) => event.stopPropagation()}>
      <Label>{t('SearchLabel')}</Label>
      <ReactTags
        ref={tagInput}
        allowResize={false}
        classNames={CLASSES}
        renderLabel={() => <></>}
        renderTag={FilterTag}
        renderOption={FilterOption}
        renderInput={renderInput}
        selected={tags}
        suggestions={suggestions}
        onAdd={(tag) => setApp({ tags: [...getApp().tags, tag] })}
        onDelete={(index) =>
          setApp({ tags: getApp().tags.filter((_, i) => i !== index) })
        }
        placeholderText={t('StartTyping')}
        activateFirstOption
        collapseOnSelect
        deleteButtonText={t('RemoveTagFromList')}
      />
    </div>
  );
};

const DATE_LANGUAGES: Record<Language, string> = {
  English: 'en',
  한국어: 'ko',
  German: 'de',
  简体中文: 'zh-CN',
};

const at = (
  date: Date | null | undefined,
  ...time: [number, number, number, number]
) => (date ? new Date(new Date(date).setHours(...time)) : null);

export const DateRangePicker = () => {
  const { dates } = useApp();
  const { language } = useSettings();
  const onChange = (range: DateValueType) =>
    // Whole days. Both dates can be the same object.
    setApp({
      dates: {
        startDate: at(range?.startDate, 0, 0, 0, 0),
        endDate: at(range?.endDate, 23, 59, 59, 999),
      },
    });
  return (
    <Datepicker
      value={dates}
      onChange={onChange}
      separator={t('DateFilterSeparator')}
      displayFormat={language === '한국어' ? 'YY/MM/DD' : 'DD/MM/YY'}
      showShortcuts
      showFooter
      primaryColor="red"
      // App.css overrides its colors.
      containerClassName="relative tailwind-datepicker"
      inputClassName="relative transition-all duration-300 h-[38px] pl-4 pr-14 w-full border border-background bg-card text-foreground placeholder:text-foreground rounded-lg text-sm placeholder:text-sm"
      i18n={DATE_LANGUAGES[language]}
      configs={{
        shortcuts: {
          today: t('Today'),
          yesterday: t('Yesterday'),
          past: (days) => t(days === 7 ? 'Last7Days' : 'Last30Days'),
          currentMonth: t('ThisMonth'),
          pastMonth: t('LastMonth'),
        },
        footer: { cancel: t('Cancel'), apply: t('Apply') },
      }}
    />
  );
};
