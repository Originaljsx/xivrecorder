import { useState } from 'react';
import { api } from '../api';
import type { Match } from '../types';
import { HelpMarker, ImCombo, ImInput, ImPopup } from './imgui';
import { changeTags, TAG_OPERATIONS, type TagOperation } from './tags';

type Props = { at: { x: number; y: number }; onClose: () => void };

/** Saves with Enter. */
export const TagsPopup = ({
  match: { id, tags = '' },
  ...props
}: Props & { match: Match }) => {
  const [text, setText] = useState(tags);
  return (
    <ImPopup {...props}>
      <div className="flex items-center gap-2">
        <HelpMarker text="Comma-separate tags. Hit enter to save and close." />
        <ImInput
          autoFocus
          value={text}
          onChange={setText}
          hint="Enter tags..."
          onEnter={() => {
            void api.updateMatches([id], () => ({ tags: text.trim() }));
            props.onClose();
          }}
        />
      </div>
    </ImPopup>
  );
};

/** For all the matches that are listed. */
export const MultiTagsPopup = ({
  matches,
  ...props
}: Props & { matches: Match[] }) => {
  const [text, setText] = useState('');
  const [operation, setOperation] = useState<TagOperation>('Append');
  return (
    <ImPopup {...props}>
      <ImCombo
        value={operation}
        options={TAG_OPERATIONS}
        onChange={setOperation}
        width="100%"
      />
      <div className="flex items-center gap-2 mt-1">
        <HelpMarker
          text={
            "Comma-separate tags. Hit enter to save and close.\n\n'Append' will add all listed tags (if not present) to all matches.\n'Remove' will remove all listed tags (if present) from all matches.\n'Overwrite' will overwrite all tags on all matches with the listed tags."
          }
        />
        <ImInput
          value={text}
          onChange={setText}
          hint="Enter tags..."
          onEnter={() => {
            const ids = matches.map(({ id }) => id);
            void api.updateMatches(ids, (match) => ({
              tags: changeTags(match, text, operation),
            }));
            props.onClose();
          }}
        />
      </div>
    </ImPopup>
  );
};
