def score_headlines(df, batch_size=25):
    results = {}
    batches = failed = 0
    for start in range(0, len(df), batch_size):
        batch = df.iloc[start:start + batch_size]
        lines = "\n".join(f"{n}. {t}" for n, t in enumerate(batch["title"]))
        batches += 1
        try:
            answer = ask_llama(PROMPT.format(lines=lines))
            parsed = parse_answer(answer)
            if not parsed:
                print("Llama answered, but I could not read it. Start of answer:", answer[:300])
                failed += 1
        except Exception as e:
            print("Batch skipped:", e)
            failed += 1
            parsed = {}
        for n, idx in enumerate(batch.index):
            results[idx] = parsed.get(n, ([], 0.0, 0.0))
        time.sleep(1)
    if batches and failed == batches:
        sys.exit("Llama failed on every batch, so nothing was saved. See the lines above.")
    df = df.copy()
    df["tickers"] = [results[i][0] for i in df.index]
    df["sentiment"] = [results[i][1] for i in df.index]
    df["surprise"] = [results[i][2] for i in df.index]
    return df
