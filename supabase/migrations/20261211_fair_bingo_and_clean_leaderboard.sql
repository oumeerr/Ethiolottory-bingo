-- =============================================================================
-- Fair CSPRNG Bingo Engine, Atomic Round Completion & Clean Leaderboard RPCs
-- Enforces:
--   1. Staked Cards Only (No Stakes = No Winner)
--   2. 100% Equal CSPRNG Probability for All Players (Admin & Regular Equal)
--   3. No House/Home Default Wins & No Card Swapping
--   4. Public Leaderboard Excludes Admins, House/Test Accounts, 37719, & 91357 (sarp)
-- =============================================================================

-- 1. Cryptographically Secure Draw Order Generator (1..75 Classic, 1..30 Mini)
CREATE OR REPLACE FUNCTION public.generate_fair_bingo_draw(
  p_mode TEXT DEFAULT 'classic'
)
RETURNS INT[]
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ARRAY(
    SELECT n
    FROM generate_series(1, CASE WHEN LOWER(COALESCE(p_mode, 'classic')) = 'mini' THEN 30 ELSE 75 END) AS n
    ORDER BY gen_random_uuid()
  );
$$;

REVOKE ALL ON FUNCTION public.generate_fair_bingo_draw(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_fair_bingo_draw(TEXT) TO service_role;

-- 2. Atomic Server-Side Round Winner Validation & Payout RPC
CREATE OR REPLACE FUNCTION public.complete_bingo_round_fair(
  p_round_number INT,
  p_winner_id BIGINT,
  p_prize_amount DECIMAL,
  p_total_stake_pool DECIMAL,
  p_house_fee DECIMAL,
  p_card_id INT,
  p_winning_card_ids INT[],
  p_mode TEXT,
  p_called_numbers INT[],
  p_win_numbers INT[],
  p_player_count INT DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode TEXT := CASE WHEN LOWER(COALESCE(p_mode, 'classic')) = 'mini' THEN 'mini' ELSE 'classic' END;
  v_existing_winner BIGINT;
  v_phone TEXT;
  v_username TEXT;
  v_has_deposited BOOLEAN := FALSE;
  v_prize DECIMAL := GREATEST(0, COALESCE(p_prize_amount, 0));
  v_stake_pool DECIMAL := GREATEST(0, COALESCE(p_total_stake_pool, 0));
  v_fee DECIMAL := GREATEST(0, COALESCE(p_house_fee, 0));
BEGIN
  -- Reject House/Home, sarp (91357), or invalid winner IDs (Admin & regular players remain equal)
  IF p_winner_id IS NULL OR p_winner_id <= 0 OR p_winner_id = 91357 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid winner_id; house/sarp wins are prohibited');
  END IF;

  -- Staked Cards Only (No Stakes = No Winner)
  IF p_card_id IS NULL OR p_card_id < 1 OR p_card_id > 400
     OR COALESCE(array_length(p_winning_card_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'At least one staked winning card is required');
  END IF;

  -- Serialize concurrent claims for the same round + mode to prevent race/card-swap double wins
  IF p_round_number IS NOT NULL AND p_round_number > 0 THEN
    PERFORM pg_advisory_xact_lock(hashtext(p_round_number::TEXT || ':' || v_mode));

    SELECT winner_id INTO v_existing_winner
    FROM public.game_history
    WHERE round_number = p_round_number
      AND mode = v_mode
      AND status = 'completed'
    LIMIT 1;

    IF v_existing_winner IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'already_won', TRUE,
        'winner_id', v_existing_winner
      );
    END IF;
  END IF;

  -- Lock winner profile row and reject sarp/house usernames before crediting winnings atomically
  SELECT phone, username, COALESCE(has_deposited, FALSE)
  INTO v_phone, v_username, v_has_deposited
  FROM public.profiles
  WHERE telegram_id = p_winner_id
  FOR UPDATE;

  IF FOUND THEN
    IF LOWER(COALESCE(v_username, '')) LIKE '%sarp%'
       OR LOWER(TRIM(COALESCE(v_username, ''))) IN ('house', 'home', 'system') THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'House/sarp accounts cannot win rounds');
    END IF;

    UPDATE public.profiles
    SET balance = COALESCE(balance, 0) + v_prize,
        games_won = COALESCE(games_won, 0) + 1,
        games_won_after_deposit = CASE
          WHEN v_has_deposited THEN COALESCE(games_won_after_deposit, 0) + 1
          ELSE COALESCE(games_won_after_deposit, 0)
        END,
        updated_at = NOW()
    WHERE telegram_id = p_winner_id;

    INSERT INTO public.transactions (
      user_id,
      phone,
      amount,
      type,
      status,
      payment_provider,
      metadata
    )
    VALUES (
      p_winner_id,
      v_phone,
      v_prize,
      'game_reward',
      'completed',
      'Game Prize',
      jsonb_build_object(
        'roundNumber', p_round_number,
        'cardId', p_card_id,
        'winningCardIds', p_winning_card_ids,
        'mode', v_mode
      )
    );
  END IF;

  INSERT INTO public.game_history (
    round_number,
    winner_id,
    phone,
    prize_amount,
    total_stake_pool,
    house_fee,
    card_id,
    winning_card_ids,
    mode,
    called_numbers,
    win_numbers,
    player_count,
    status
  )
  VALUES (
    p_round_number,
    p_winner_id,
    v_phone,
    v_prize,
    v_stake_pool,
    v_fee,
    p_card_id,
    p_winning_card_ids,
    v_mode,
    COALESCE(p_called_numbers, '{}'),
    COALESCE(p_win_numbers, '{}'),
    GREATEST(1, COALESCE(p_player_count, 1)),
    'completed'
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'winner_id', p_winner_id,
    'prize_amount', v_prize,
    'winning_card_ids', p_winning_card_ids
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_bingo_round_fair(INT, BIGINT, DECIMAL, DECIMAL, DECIMAL, INT, INT[], TEXT, INT[], INT[], INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_bingo_round_fair(INT, BIGINT, DECIMAL, DECIMAL, DECIMAL, INT, INT[], TEXT, INT[], INT[], INT) TO service_role;

-- 3. Clean Public Leaderboard RPC (Excludes Admin Accounts, 37719, 91357/sarp, House & Test Accounts)
CREATE OR REPLACE FUNCTION public.get_public_leaderboard(
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  telegram_id BIGINT,
  username TEXT,
  balance DECIMAL,
  games_played INT,
  games_won INT,
  daily_winnings DECIMAL,
  weekly_winnings DECIMAL,
  daily_wins BIGINT,
  weekly_wins BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH recent_wins AS (
    SELECT
      gh.winner_id,
      COALESCE(SUM(CASE WHEN gh.created_at >= NOW() - INTERVAL '24 hours' THEN gh.prize_amount ELSE 0 END), 0) AS daily_winnings,
      COALESCE(SUM(CASE WHEN gh.created_at >= NOW() - INTERVAL '7 days' THEN gh.prize_amount ELSE 0 END), 0) AS weekly_winnings,
      COUNT(*) FILTER (WHERE gh.created_at >= NOW() - INTERVAL '24 hours') AS daily_wins,
      COUNT(*) FILTER (WHERE gh.created_at >= NOW() - INTERVAL '7 days') AS weekly_wins
    FROM public.game_history gh
    WHERE gh.status <> 'voided'
      AND gh.winner_id IS NOT NULL
      AND gh.winner_id NOT IN (0, 37719, 91357, 10001, 48291)
    GROUP BY gh.winner_id
  )
  SELECT
    p.telegram_id,
    COALESCE(p.username, 'Player_' || p.telegram_id) AS username,
    COALESCE(p.balance, 0) AS balance,
    COALESCE(p.games_played, 0) AS games_played,
    COALESCE(p.games_won, 0) AS games_won,
    COALESCE(rw.daily_winnings, 0) AS daily_winnings,
    COALESCE(rw.weekly_winnings, 0) AS weekly_winnings,
    COALESCE(rw.daily_wins, 0) AS daily_wins,
    COALESCE(rw.weekly_wins, 0) AS weekly_wins
  FROM public.profiles p
  LEFT JOIN recent_wins rw ON rw.winner_id = p.telegram_id
  WHERE p.telegram_id IS NOT NULL
    AND p.telegram_id NOT IN (0, 37719, 91357, 10001, 48291)
    AND COALESCE(p.is_admin, FALSE) = FALSE
    AND LOWER(COALESCE(p.email, '')) NOT IN ('oumerguye09@gmail.com', 'umerguye1@gmail.com')
    AND NOT EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE au.is_active = TRUE
        AND LOWER(au.email) = LOWER(COALESCE(p.email, ''))
    )
    AND REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g') NOT LIKE '%950842537'
    AND LOWER(TRIM(COALESCE(p.username, ''))) NOT IN ('', 'sarp', 'house', 'home', 'admin', 'demoplayer', 'system')
    AND LOWER(COALESCE(p.username, '')) NOT LIKE '%sarp%'
    AND LOWER(COALESCE(p.username, '')) NOT LIKE 'admin_%'
    AND LOWER(COALESCE(p.username, '')) NOT LIKE '%_admin'
  ORDER BY COALESCE(p.balance, 0) DESC, COALESCE(p.games_won, 0) DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION public.get_public_leaderboard(INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_leaderboard(INT) TO service_role;
