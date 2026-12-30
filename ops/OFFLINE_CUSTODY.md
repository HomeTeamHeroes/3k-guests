# Offline recovery key custody

**Procedure for Pajulahti and Kisakallio · 30 December 2026.** The service owner and IT alternate carry this out separately for each campus before its first production backup. This procedure alone does not establish custody. Keep customer access closed and scheduled writers off until separately authorised.

## Prepare one campus at a time

1. The service owner names the primary custodian and an IT alternate, confirms who may declare an incident in their absence and records how to contact them privately. Allocate two separate physical locations. Each must be accessible during an outage without the other site, the app or the cloud accounts.
2. IT prepares a clean offline workstation with a verified distribution of [age](https://github.com/FiloSottile/age) and two freshly encrypted removable drives for this campus. Give each drive a different unlock secret. Store each secret separately from its drive under the organisation's approved offline access procedure. Test the alternate access path without the primary custodian. See [NIST SP 800-57 Part 1, section 6.2.2](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf) for key management guidance.
3. Use a private session with networking, synchronisation, screen capture, shell tracing and session recording off. Work only on verified encrypted volumes. Use a new directory per campus and key version. Keep the working directory on a separate approved encrypted volume for the fictional challenge and its ciphertext. Never handle either campus's private material in chat, email, Git, tickets, CI, application configuration or cloud storage.

## Generate and prove both copies

The commands use the native X25519 format supported by the [restore command](../scripts/production-recovery.js). It reads a plain age identity **inside the unlocked encrypted drive**. It cannot prompt for an encrypted identity file. Never run the generator without an output file. Use the actual mounted paths in a private local session. The examples assume a POSIX shell and directories already created on the two encrypted volumes.

1. Confirm the volumes are physically distinct, unlocked and mounted. Set `PRIMARY` and `ALTERNATE` to the new directories. Stop if a target already exists, a volume is missing or any command fails. Generate once for the current campus.

   ```sh
   set -eu
   umask 077
   test -d "${PRIMARY:?}" && test -d "${ALTERNATE:?}" || exit 1
   test ! -e "$PRIMARY/identity.txt" || exit 1
   test ! -e "$ALTERNATE/identity.txt" || exit 1
   age-keygen -o "$PRIMARY/identity.txt"
   age-keygen -y -o "$PRIMARY/recipient.txt" "$PRIMARY/identity.txt"
   cp "$PRIMARY/identity.txt" "$ALTERNATE/identity.txt"
   age-keygen -y -o "$ALTERNATE/recipient.txt" "$ALTERNATE/identity.txt"
   cmp "$PRIMARY/recipient.txt" "$ALTERNATE/recipient.txt"
   ```

2. Both custodians compare and record the full public recipient in the private inventory. It must differ from the other campus, preview and previous versions. Create a non-empty fictional `challenge.txt` naming this campus and version in the encrypted working directory. Keep the challenge, encrypted test and public recipient available to both custodians separately from the drives.

   ```sh
   test -s challenge.txt || exit 1
   test ! -e challenge.age || exit 1
   age -R "$PRIMARY/recipient.txt" -o challenge.age challenge.txt
   ```

3. Eject both drives. Each custodian separately retrieves and unlocks their own drive, with the other drive unavailable. In a fresh offline session, set `COPY` to the mounted copy's directory. Use a fresh output name and the original challenge. Require successful exit from both commands.

   ```sh
   set -eu
   umask 077
   test ! -e "${COPY:?}/verified.txt" || exit 1
   age -d -i "$COPY/identity.txt" -o "$COPY/verified.txt" challenge.age
   cmp challenge.txt "$COPY/verified.txt"
   ```

4. Lock, seal and store the drives separately. Transfer only the verified public recipient for the writer's `GUIDE_BACKUP_RECIPIENT`. Compare it again at entry. Keep the receipt signing secret, independent receipt copies and separate read-only archive access outside this handover. Never give the writer a decryption key. Repeat from the beginning with different drives and a freshly generated identity for the other campus.

## Recovery and review

- On a recorded incident or approved drill, select the campus, exact UTC slot and key version from independent records. Log the start time, authorisation and release of the sealed copy. Follow the [isolated restore procedure](PRODUCTION.md#restore-into-an-isolated-project). The isolated recovery host needs only the matching drive, mounted read-only for key use. Set `GUIDE_RECOVERY_KEY_FILE` to the mounted identity path. Keep the key off persistent host storage. Close the recovery process, unmount and relock the drive, return it and record elapsed time.
- Before the first scheduled run, prove the handover and test decryption. After activation, rehearse an isolated restore monthly. Every six months and after personnel changes, rehearse with the primary unavailable. Include retrieval, provisioning and private checks against the one-hour loss and four-hour recovery targets. A restore never authorises reopening or sending mail.
- If a drive is missing, a seal is broken, access may have leaked or a check fails, notify the incident lead immediately. Preserve existing points. Verify the alternate copy, investigate exposure and provision a new key pair under owner approval. Test the new writer recipient and a fresh isolated restore. Rotation cannot undo earlier exposure.
- Retain previous identities until every dependent recovery set, shared image and authorised hold has been accounted for. After the owner and privacy lead approve retirement, destroy both copies and their unlock material under the organisation's media disposal procedure. Record witnesses and date.

## Private sign-off record

Use the [blank handover sheets](../output/pdf/Recovery-key-handover.pdf) for the initial check. Print the relevant page or save a private copy outside the repository **before** filling it in. Keep the completed record in the organisation's restricted inventory. Never include a private key, passphrase or recovery code. Use one record per campus and version.

| Record | Evidence |
| --- | --- |
| Scope | Campus, production project reference, key version, full public recipient, first and last applicable UTC slots |
| Custody | Primary and alternate, emergency authority, sealed asset references, location references and separate access procedure |
| Acceptance | Generation date, two successful independent decryptions, alternate retrieval time, writer recipient comparison and owner sign-off |
| Reviews | Last drill, next review, exceptions, incident references and each release and return |
| Retirement | Last dependent copy and hold cleared, dual approval, disposal method, witnesses and UTC date |
