export const currentMinute = () => Math.floor(Date.now() / 60000);

export async function countRequest(db, client, minute = currentMinute()) {
  const row = await db
    .prepare(
      `INSERT INTO request_windows VALUES(?,?,1)
     ON CONFLICT(minute,client) DO UPDATE SET requests=requests+1 RETURNING requests`,
    )
    .bind(client, minute)
    .first();
  return row.requests;
}
