/**
 * How to encode a clip. Copying the video is instant but can only start on a
 * keyframe, so the clip would begin up to a second before the chosen point.
 * Encoding it again starts and ends on the exact frame.
 *
 * Returns the FFmpeg video options to try in order: the graphics card the
 * recording was made with, then the processor, which always works.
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
