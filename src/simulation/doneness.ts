/** Names the doneness for the highest temperature that the coolest point of the cut reached. */
export function donenessName(peakCelsius: number): string {
  if (peakCelsius < 46) return 'Nearly raw';
  if (peakCelsius < 55) return 'Rare';
  if (peakCelsius < 60) return 'Medium rare';
  if (peakCelsius < 65) return 'Medium';
  if (peakCelsius < 71) return 'Medium well';
  return 'Well done';
}
