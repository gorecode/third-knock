# Третий стук

## [Играть](https://gorecode.github.io/third-knock/) · опубликованная ранее версия

**[Скачать D для запуска офлайн](https://raw.githubusercontent.com/gorecode/third-knock/refs/heads/feature/third-knock-d/evidence/v4-fix/third-knock-d.zip)** · D доступна в ZIP. Страница на GitHub Pages осталась без изменений.

[Эпизод C](evidence/v4/C/episode.mp4) · [Эпизод D](evidence/v4-fix/D/episode.mp4) · [Удар и погоня после проверки](evidence/v4-fix/README.md) · [D до правки](evidence/v4/D/episode.mp4) · [Сравнение и замеры](evidence/v4/README.md) · [Звуковые подсказки C](evidence/v3/)

**[Скачать версию B для компьютера](https://raw.githubusercontent.com/gorecode/third-knock/refs/heads/feature/third-knock-b/evidence/v2/third-knock-b.zip)** · [Игровая запись со звуком](evidence/v2/episode.mp4) · [Сравнение с A](evidence/v2/report.md)

На станции под водой погас свет. Надо добраться до генератора, но за переборкой кто-то просит о помощи. Лучше играть в наушниках. Удары, направление и шум механизмов дублируются текстом.

![Удар лапы у насоса, игровой кадр D](evidence/v4-fix/D/strike.jpg)

## Запуск D

Распакуйте ZIP и выполните в папке, где лежит каталог `dist`

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Откройте [127.0.0.1:4173](http://127.0.0.1:4173/) в настольном Chromium с WebGL 2 и аппаратным ускорением и нажмите «Играть». В корне репозитория можно использовать `npm run serve`. Все ресурсы уже в `dist/`. Интернет и установка пакетов для игры не нужны.

| Клавиши | Действие |
|---|---|
| WASD и мышь | Шаг и обзор |
| Shift | Бежать. Следите за шумом и воздухом при погружении |
| E | Использовать ближайший предмет. Если есть полоса прогресса, удерживать |
| Esc | Пауза. Продолжение только по кнопке |
| H | Обычные подсказки → подробные предупреждения → скрыть интерфейс и субтитры → обычные подсказки |

Для сравнения с концептом откройте [полный профиль](http://127.0.0.1:4173/?quality=full). Это штатный режим для видеокарты. На llvmpipe и SwiftShader включается [экономный профиль](http://127.0.0.1:4173/?quality=eco) с пониженным внутренним разрешением. Переключатель на стартовом экране перезагружает страницу.

Запасной предохранитель лежит у входа на мостик. После первого цикла насос можно переключать у генератора и на развилке. Воздух пополняется при всплытии. По жёлтым стрелкам можно выйти из глубокого кармана.

В капсуле идите к креслам для запуска. До окончания отсчёта можно отпустить E, вернуться к двери и выйти. Контрольная точка действует до перезагрузки страницы или новой игры.

## Сборка и проверки

Проверено с Node.js 24.22.2 и npm 11.19.1. Для установки зависимостей нужен npm или заполненный локальный кеш.

```sh
npm ci
npm test
npm run typecheck
npm run lint
npm run build
node scripts/check-pages.mjs
sha256sum -c evidence/v4-fix/SHA256SUMS
npm run serve
```

Симуляция находится в `src/game.ts`, геометрия станции в `station.ts` и `industry.ts`, персонажи в `actors.ts` и `cast.ts`, эффекты в `lighting.ts`, `film.ts`, `material.ts`, `economy.ts` и `water.ts`. Интерфейс, ввод и звук находятся в `index.html`, `src/main.ts`, `src/interface.ts` и `src/sound.ts`. Лицензия Three.js включена в сборку.

### Модели

Готовый GLB лежит в `art/`. Для повторного экспорта из Blender без оконного интерфейса использовались Linux x86-64, Python 3.11 и uv.

```sh
uv venv --python 3.11 .scratch/blender
uv pip install --python .scratch/blender/bin/python bpy==4.5.3 numpy==1.26.4 pillow==13.0.0
.scratch/blender/bin/python -B art/test_cast.py
.scratch/blender/bin/python -B art/cast.py
npm run build
cmp art/cast.glb dist/cast.glb
```

При проверке зависимостей `uv pip check` сообщил о несовместимости платформы для bpy 4.5.3. В установленном файле WHEEL стоит метка `cp39`. На этой машине модуль загрузился в CPython 3.11.15, прошёл 11 тестов и повторил экспорт побайтно. Для запуска игры и пересборки из готового GLB Blender не нужен.

### Публикация

[Game and Pages](https://github.com/gorecode/third-knock/actions/workflows/pages.yml) проверяет PR в `main` и `feature/third-knock`. Проверки ограничивают сборку четырьмя файлами, проверяют относительные пути и встроенные текстуры модели. В CI результат сборки должен совпасть с сохранённым `dist/`.

Загрузка артефакта Pages и развёртывание разрешены только после успешных проверок при обновлении `main`. Для D публикация не запускалась. Для сравнения сохранены [материалы A](evidence/report.md), [B](evidence/v2/report.md) и [C](evidence/v3/). Контрольные суммы предыдущих итераций относятся к их собственным сборкам.

### Повторение в браузере

[Команды для сравнения C и D](evidence/v4/README.md). Для обычного прохождения приведённые ниже команды используют текущую сборку. Проверка verify-v2 читает архив B.

Далее раскрываются события игры. Нужны Linux, Xvfb, Chromium, FFmpeg с libx264 и ffprobe. Оставьте сервер на порту 4173 и откройте второй терминал. Установите Chromium через `npx playwright install chromium` или укажите свой исполняемый файл через `CHROME`.

```sh
xvfb-run -a -s '-screen 0 1440x900x24' node scripts/check-offline.mjs
export OUT=.scratch/replay-d TIMEOUT_FACTOR=7 SMALL=1
for run in water catch solo pair perf; do
  xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs "$run" || exit 1
done
xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs episode --record
OUT=.scratch/turn-d PROFILE=quality=full xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs survey
OUT=.scratch/frames-d PROFILE=quality=full STILLS=1 xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs episode
OUT=.scratch/native-d PROFILE=quality=full xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs perf
OUT=evidence/v2 node scripts/verify-v2.mjs
```

Последняя команда проверяет приложенную подборку журналов и видео. `BASE` меняет адрес локального сервера. Для записи скрипт захватывает окно X11 и копию выхода Web Audio. Смещение окна подобрано для Chromium под Xvfb. Время подачи ввода зависит от нагрузки. `SMALL=1` уменьшает окно только на подходе к месту измерения или съёмки. В момент съёмки и измерения окно 1280×720. Переменная `TIMEOUT_FACTOR` меняет только предел ожидания сценария.

Скрипт читает телеметрию со страницы `/?trace`, управляет мышью и клавиатурой Playwright и блокирует внешние запросы. В журналах `ms` измеряется от начала навигации, `t` и `event.time` — в игровых секундах от начала попытки. В [отчёте B](evidence/v2/report.md) есть маршрут сравнения и ограничения.

Для контрольного прохода A нужны история с `820499f` и скрипт из B. Чтобы извлечь только файлы игры в новую папку и не переключать ветки, выполните в корне B

```sh
mkdir -p .scratch
original=$(mktemp -d .scratch/original.XXXXXX)
git archive 820499f dist | tar -xf - -C "$original"
(cd "$original" && sha256sum -c ../../evidence/SHA256SUMS)
python3 -m http.server 4180 --bind 127.0.0.1 --directory "$original/dist"
```

В другом терминале, после остановки предыдущей видеозаписи

```sh
BASE=http://127.0.0.1:4180 OUT=.scratch/replay-a SMALL=1 TIMEOUT_FACTOR=7 xvfb-run -a -s '-screen 0 1440x900x24' node scripts/play.mjs episode --record
```

[Снимок A в Git](https://github.com/gorecode/third-knock/tree/820499f) · [Отчёт A](evidence/report.md) · [Исходное задание](evidence/prompt.md) · [Погоня A](evidence/chase.mp4) · [Один](evidence/solo.mp4) · [Вдвоём](evidence/pair.mp4). Файл `evidence/SHA256SUMS` относится к версии A.
