-- =====================================================================
--  Test bazy danych – Asystent planowania podróży
--  Przygotowanie bazy (migracje + dane demo):
--    dotnet run --project backend/TravelAssistant.DbTool
--  Uruchomienie testu:
--    docker exec -i travel_assistant_db psql -U dev_user -d travel_assistant < tests/db/test_bazy.sql
--  Wszystko dzieje się w transakcji zakończonej ROLLBACK – dane w bazie się NIE zmieniają.
-- =====================================================================
\set QUIET on
\set ON_ERROR_STOP on
\pset footer off
SET client_min_messages = warning;
\o /dev/null

BEGIN;

CREATE TEMP TABLE wyniki (
    nr     SERIAL,
    test   TEXT,
    wynik  TEXT
) ON COMMIT DROP;

-- Pomocnik: zapisuje wynik testu
CREATE FUNCTION pg_temp.ok(t TEXT, warunek BOOLEAN) RETURNS VOID AS $$
    INSERT INTO wyniki (test, wynik) VALUES (t, CASE WHEN warunek THEN '✅ OK' ELSE '❌ BŁĄD' END);
$$ LANGUAGE sql;

-- Identyfikatory danych demo (nadawane przy wstawianiu, więc szukamy ich po nazwach)
CREATE TEMP TABLE demo ON COMMIT DROP AS
SELECT
    (SELECT id FROM users WHERE email = 'demo@travel.local')                         AS user_id,
    (SELECT id FROM trip_plans WHERE title = 'Włoskie Wakacje' LIMIT 1)              AS sycylia_id,
    (SELECT id FROM trip_plans WHERE title = 'Mecz Chelsea' LIMIT 1)                 AS londyn_id,
    (SELECT d.id FROM trip_days d JOIN trip_plans p ON p.id = d.trip_plan_id
      WHERE p.title = 'Włoskie Wakacje' AND d.day_number = 1 LIMIT 1)                AS sycylia_dzien1_id;

-- ---------------------------------------------------------------------
-- 1. Struktura
-- ---------------------------------------------------------------------
SELECT pg_temp.ok('Istnieje 9 tabel aplikacji (w tym budżet, odwiedzone miejsca, bufor krajów)',
    (SELECT count(*) FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('users','trip_requests','trip_plans','trip_days','trip_items','packing_list_items',
                           'budget_items','visited_places','country_info')) = 9);

SELECT pg_temp.ok('Migracje EF Core zapisane w historii (co najmniej 3)',
    (SELECT count(*) FROM "__EFMigrationsHistory") >= 3);

-- ---------------------------------------------------------------------
-- 2. Dane demo
-- ---------------------------------------------------------------------
SELECT pg_temp.ok('Konto demo istnieje, hasło jako hash bcrypt (nie jawnym tekstem)',
    (SELECT password_hash LIKE '$2a$%' AND password_hash <> 'haslo123' FROM users WHERE email = 'demo@travel.local'));

SELECT pg_temp.ok('Konto demo ma 3 podróże jak we froncie',
    (SELECT count(*) FROM trip_plans WHERE user_id = (SELECT user_id FROM demo)) = 3);

SELECT pg_temp.ok('"Włoskie Wakacje": 5 dni i 18 punktów planu',
    (SELECT count(DISTINCT d.id) = 5 AND count(i.id) = 18
       FROM trip_days d JOIN trip_items i ON i.trip_day_id = d.id
      WHERE d.trip_plan_id = (SELECT sycylia_id FROM demo)));

SELECT pg_temp.ok('"Zima w Barcelonie" trwa dziś (daty liczone od dnia wstawienia danych)',
    (SELECT current_date BETWEEN start_date AND end_date FROM trip_plans WHERE title = 'Zima w Barcelonie' LIMIT 1));

SELECT pg_temp.ok('Koszty stałe + plan Sycylii mieszczą się w budżecie 4500 PLN',
    (SELECT (SELECT sum(cost) FROM budget_items WHERE trip_plan_id = p.id)
          + (SELECT sum(i.estimated_cost) FROM trip_days d JOIN trip_items i ON i.trip_day_id = d.id WHERE d.trip_plan_id = p.id)
          <= p.budget
       FROM trip_plans p WHERE p.id = (SELECT sycylia_id FROM demo)));

-- ---------------------------------------------------------------------
-- 3. Ograniczenia – baza sama odrzuca złe dane
-- ---------------------------------------------------------------------
DO $$ BEGIN
    INSERT INTO trip_items (trip_day_id, type, title, estimated_cost, latitude, longitude, order_index)
    VALUES ((SELECT sycylia_dzien1_id FROM demo), 'rakieta', 'Zły typ', 0, 37.5, 15.0, 9);
    PERFORM pg_temp.ok('Odrzuca punkt z typem innym niż activity/transport', false);
EXCEPTION WHEN check_violation THEN
    PERFORM pg_temp.ok('Odrzuca punkt z typem innym niż activity/transport', true);
END $$;

DO $$ BEGIN
    INSERT INTO trip_items (trip_day_id, type, title, estimated_cost, latitude, longitude, order_index)
    VALUES ((SELECT sycylia_dzien1_id FROM demo), 'activity', 'Poza mapą', 0, 123.0, 15.0, 9);
    PERFORM pg_temp.ok('Odrzuca współrzędne spoza zakresu (szerokość 123°)', false);
EXCEPTION WHEN check_violation OR numeric_value_out_of_range THEN
    PERFORM pg_temp.ok('Odrzuca współrzędne spoza zakresu (szerokość 123°)', true);
END $$;

DO $$ BEGIN
    UPDATE trip_days SET color = 'zielony' WHERE id = (SELECT sycylia_dzien1_id FROM demo);
    PERFORM pg_temp.ok('Odrzuca kolor dnia, który nie jest HEX (#10b981)', false);
EXCEPTION WHEN check_violation THEN
    PERFORM pg_temp.ok('Odrzuca kolor dnia, który nie jest HEX (#10b981)', true);
END $$;

DO $$ BEGIN
    INSERT INTO trip_days (trip_plan_id, day_number, date)
    VALUES ((SELECT sycylia_id FROM demo), 1, '2026-05-25');
    PERFORM pg_temp.ok('Odrzuca dwa "Dzień 1" w tej samej podróży', false);
EXCEPTION WHEN unique_violation THEN
    PERFORM pg_temp.ok('Odrzuca dwa "Dzień 1" w tej samej podróży', true);
END $$;

DO $$ BEGIN
    INSERT INTO trip_plans (user_id, title, start_date, end_date, total_estimated_cost)
    VALUES ((SELECT user_id FROM demo), 'Wstecz', '2027-06-10', '2027-06-01', 0);
    PERFORM pg_temp.ok('Odrzuca podróż kończącą się przed startem', false);
EXCEPTION WHEN check_violation THEN
    PERFORM pg_temp.ok('Odrzuca podróż kończącą się przed startem', true);
END $$;

DO $$ BEGIN
    INSERT INTO budget_items (trip_plan_id, title, category, cost, order_index)
    VALUES ((SELECT sycylia_id FROM demo), 'Pamiątki', 'Zakupy', 10, 9);
    PERFORM pg_temp.ok('Odrzuca koszt z kategorią spoza listy (Loty, Hotel, ... Inne)', false);
EXCEPTION WHEN check_violation THEN
    PERFORM pg_temp.ok('Odrzuca koszt z kategorią spoza listy (Loty, Hotel, ... Inne)', true);
END $$;

DO $$ BEGIN
    INSERT INTO visited_places (user_id, name, kind, lat, lng)
    SELECT user_id, 'Londyn ponownie', 'city', lat, lng FROM visited_places WHERE name = 'Londyn' LIMIT 1;
    PERFORM pg_temp.ok('Odrzuca to samo odwiedzone miejsce dwa razy', false);
EXCEPTION WHEN unique_violation THEN
    PERFORM pg_temp.ok('Odrzuca to samo odwiedzone miejsce dwa razy', true);
END $$;

DO $$ BEGIN
    INSERT INTO users (email, password_hash) VALUES ('demo@travel.local', 'x');
    PERFORM pg_temp.ok('Odrzuca drugie konto z tym samym e-mailem', false);
EXCEPTION WHEN unique_violation THEN
    PERFORM pg_temp.ok('Odrzuca drugie konto z tym samym e-mailem', true);
END $$;

-- ---------------------------------------------------------------------
-- 4. Relacje – usuwanie kaskadowe i SET NULL
-- ---------------------------------------------------------------------
WITH r AS (
    INSERT INTO trip_requests (user_id, start_date, end_date, interests)
    VALUES ((SELECT user_id FROM demo), '2027-04-10', '2027-04-12', ARRAY['food'])
    RETURNING id
)
UPDATE trip_plans SET trip_request_id = (SELECT id FROM r) WHERE id = (SELECT londyn_id FROM demo);
DELETE FROM trip_requests WHERE id = (SELECT trip_request_id FROM trip_plans WHERE id = (SELECT londyn_id FROM demo));
SELECT pg_temp.ok('Usunięcie zapytania AI zostawia podróż (SET NULL)',
    (SELECT trip_request_id IS NULL FROM trip_plans WHERE id = (SELECT londyn_id FROM demo)));

DELETE FROM trip_plans WHERE id = (SELECT sycylia_id FROM demo);
SELECT pg_temp.ok('Usunięcie podróży kasuje dni, punkty, budżet i listę rzeczy (CASCADE)',
    NOT EXISTS (SELECT 1 FROM trip_days WHERE trip_plan_id = (SELECT sycylia_id FROM demo))
    AND NOT EXISTS (SELECT 1 FROM trip_items WHERE trip_day_id = (SELECT sycylia_dzien1_id FROM demo))
    AND NOT EXISTS (SELECT 1 FROM budget_items WHERE trip_plan_id = (SELECT sycylia_id FROM demo))
    AND NOT EXISTS (SELECT 1 FROM packing_list_items WHERE trip_plan_id = (SELECT sycylia_id FROM demo)));

DELETE FROM users WHERE email = 'demo@travel.local';
SELECT pg_temp.ok('Usunięcie użytkownika kasuje jego podróże i odwiedzone miejsca (CASCADE)',
    NOT EXISTS (SELECT 1 FROM trip_plans WHERE user_id = (SELECT user_id FROM demo))
    AND NOT EXISTS (SELECT 1 FROM visited_places WHERE user_id = (SELECT user_id FROM demo)));

-- ---------------------------------------------------------------------
-- Wynik
-- ---------------------------------------------------------------------
\o
\echo
\echo '==================== TEST BAZY DANYCH ===================='
SELECT nr AS "#", test AS "Co sprawdzamy", wynik AS "Wynik" FROM wyniki ORDER BY nr;
SELECT count(*) FILTER (WHERE wynik LIKE '✅%') || ' / ' || count(*) || ' testów zaliczonych' AS "Podsumowanie" FROM wyniki;
\echo 'Wszystkie zmiany cofnięte (ROLLBACK) – dane w bazie bez zmian.'

ROLLBACK;
