import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';

/** Font Awesome, as in Dalamud's buttons. */
const FaIcon = ({
  icon: [width, height, , , path],
  size = 13,
}: {
  icon: IconDefinition['icon'];
  size?: number;
}) => (
  <svg viewBox={`0 0 ${width} ${height}`} height={size} fill="currentColor">
    <path d={typeof path === 'string' ? path : path.join('')} />
  </svg>
);

export default FaIcon;
