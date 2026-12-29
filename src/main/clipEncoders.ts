/**
 * Stream copy can only start on a keyframe, up to a second early, so clips are
 * re-encoded.
 * Returns FFmpeg options to try in order: the recording's GPU encoder, then
 * x264.
 */
const X264 = ['-c:v libx264', '-preset veryfast', '-crf 18'];

const clipEncoders = (recordedWith: string | undefined): string[][] => {
  const name = (recordedWith ?? '').toLowerCase();
  let codec = 'h264';
  if (/hevc|h265/.test(name)) codec = 'hevc';
  else if (/av1/.test(name)) codec = 'av1';

  if (/nvenc/.test(name)) {
    return [
      [
        `-c:v ${codec}_nvenc`,
        '-preset p5',
        '-rc vbr',
        `-cq ${codec === 'av1' ? 24 : 19}`,
        '-b:v 0',
      ],
      X264,
    ];
  }
  if (/amf|amd/.test(name)) {
    const qp = codec === 'av1' ? 70 : 19;
    return [
      [`-c:v ${codec}_amf`, '-rc cqp', `-qp_i ${qp}`, `-qp_p ${qp}`],
      X264,
    ];
  }
  return [X264];
};

export default clipEncoders;
