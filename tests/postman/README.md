# Testy API w Postmanie

Kolekcja `TravelAssistant.postman_collection.json` sprawdza endpointy REST API (29 zapytań, 49 asercji):
konto i logowanie JWT (rejestracja, 409 dla zajętego e-maila, 401 dla złego hasła), wymaganie tokenu,
CRUD podróży, zapis harmonogramu, budżetu i listy rzeczy, izolację danych użytkowników (cudza podróż → 404),
odwiedzone miejsca oraz generowanie planu (endpoint `mock`, bez kosztów OpenAI) z walidacją.

Każde uruchomienie rejestruje nowe konto (`postman.<czas>@travel.local`), więc kolekcję można puszczać wielokrotnie.

## W aplikacji Postman

1. `docker compose up -d --build`
2. Postman → **Import** → oba pliki z tego folderu
3. Wybierz środowisko **local (Docker Compose)** → kolekcja → **Run**

## Z wiersza poleceń (Newman w Dockerze, bez instalowania niczego)

```bash
docker compose up -d --build
MSYS_NO_PATHCONV=1 docker run --rm --network projekt-inzynierski_default \
  -v "$(pwd)/tests/postman:/etc/newman" postman/newman:6-alpine \
  run TravelAssistant.postman_collection.json -e local.postman_environment.json \
  --env-var baseUrl=http://api:8080
```

`MSYS_NO_PATHCONV=1` jest potrzebne tylko w Git Bash na Windowsie. W CI kolekcja uruchamia się w jobie
„Docker Compose (cały system)”, gdy API udostępnia endpointy logowania.
