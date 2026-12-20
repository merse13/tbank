package db

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
)

type seedPet struct {
	name            string
	species         string
	age             string
	shelterName     string
	description     string
	assetFile       string
	goalAmount      int64
	collectedAmount int64
	status          string
	isUrgent        int
	createdAt       string
}

type seedDonation struct {
	petIndex    int
	donorName   string
	isAnonymous int
	amount      int64
	purpose     string
	message     string
	createdAt   string
}

type seedExpense struct {
	petIndex   int // -1 means NULL (general shelter expense)
	category   string
	title      string
	amount     int64
	receiptURL string
	spentAt    string
	createdAt  string
}

type seedAdoptionRequest struct {
	petIndex      int
	applicantName string
	contact       string
	message       string
	status        string
	adminNote     string
	createdAt     string
	updatedAt     string
}

// SeedOptions configures explicit database seeding or reset.
type SeedOptions struct {
	SeedAssetsDir           string
	UploadDir               string
	Reset                   bool
	IncludeAdoptionRequests bool
}

// SeedResult reports the outcome of a Seed call.
type SeedResult struct {
	Seeded           bool
	Pets             int
	Donations        int
	Expenses         int
	AdoptionRequests int
}

func seedIfEmpty(
	ctx context.Context,
	sqlDB *sql.DB,
	seedAssetsDir string,
	uploadDir string,
) error {
	_, err := Seed(ctx, sqlDB, SeedOptions{
		SeedAssetsDir: seedAssetsDir,
		UploadDir:     uploadDir,
	})
	return err
}

// Seed populates the database with demo data.
// When Reset is false, it is a no-op if the pets table already contains rows.
func Seed(ctx context.Context, sqlDB *sql.DB, opts SeedOptions) (SeedResult, error) {
	if !opts.Reset {
		var count int
		if err := sqlDB.QueryRowContext(ctx, "SELECT COUNT(*) FROM pets").Scan(&count); err != nil {
			return SeedResult{}, fmt.Errorf("count pets: %w", err)
		}
		if count > 0 {
			return countSeedResult(ctx, sqlDB, false)
		}
	}

	pets := defaultSeedPets()
	donations := defaultSeedDonations()
	expenses := defaultSeedExpenses()
	var adoptions []seedAdoptionRequest
	if opts.IncludeAdoptionRequests {
		adoptions = defaultSeedAdoptionRequests()
	}

	copySeedAssets(opts.SeedAssetsDir, opts.UploadDir, pets)

	tx, err := sqlDB.BeginTx(ctx, nil)
	if err != nil {
		return SeedResult{}, fmt.Errorf("begin seed tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if opts.Reset {
		if err := clearTablesTx(ctx, tx); err != nil {
			return SeedResult{}, err
		}
	}

	petIDs := make([]int64, 0, len(pets))
	for _, p := range pets {
		res, err := tx.ExecContext(
			ctx,
			`INSERT INTO pets (
				name, species, age, shelter_name, description, photo_url,
				goal_amount, collected_amount, status, is_urgent, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			p.name,
			p.species,
			p.age,
			p.shelterName,
			p.description,
			"/uploads/"+p.assetFile,
			p.goalAmount,
			p.collectedAmount,
			p.status,
			p.isUrgent,
			p.createdAt,
		)
		if err != nil {
			return SeedResult{}, fmt.Errorf("insert seed pet %q: %w", p.name, err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			return SeedResult{}, fmt.Errorf("last insert id for pet %q: %w", p.name, err)
		}
		petIDs = append(petIDs, id)
	}

	for _, d := range donations {
		_, err := tx.ExecContext(
			ctx,
			`INSERT INTO donations (
				pet_id, donor_name, is_anonymous, amount, purpose, message, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			petIDs[d.petIndex],
			d.donorName,
			d.isAnonymous,
			d.amount,
			d.purpose,
			d.message,
			d.createdAt,
		)
		if err != nil {
			return SeedResult{}, fmt.Errorf("insert seed donation: %w", err)
		}
	}

	for _, e := range expenses {
		var petID any
		if e.petIndex >= 0 {
			petID = petIDs[e.petIndex]
		}
		_, err := tx.ExecContext(
			ctx,
			`INSERT INTO expenses (
				pet_id, category, title, amount, receipt_url, spent_at, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			petID,
			e.category,
			e.title,
			e.amount,
			e.receiptURL,
			e.spentAt,
			e.createdAt,
		)
		if err != nil {
			return SeedResult{}, fmt.Errorf("insert seed expense %q: %w", e.title, err)
		}
	}

	for _, a := range adoptions {
		_, err := tx.ExecContext(
			ctx,
			`INSERT INTO adoption_requests (
				pet_id, applicant_name, contact, message, status, admin_note, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			petIDs[a.petIndex],
			a.applicantName,
			a.contact,
			a.message,
			a.status,
			a.adminNote,
			a.createdAt,
			a.updatedAt,
		)
		if err != nil {
			return SeedResult{}, fmt.Errorf("insert seed adoption request %q: %w", a.applicantName, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return SeedResult{}, fmt.Errorf("commit seed tx: %w", err)
	}

	return SeedResult{
		Seeded:           true,
		Pets:             len(pets),
		Donations:        len(donations),
		Expenses:         len(expenses),
		AdoptionRequests: len(adoptions),
	}, nil
}

func clearTablesTx(ctx context.Context, tx *sql.Tx) error {
	// Delete child tables before pets to satisfy ON DELETE RESTRICT foreign keys.
	tables := []string{
		"adoption_requests",
		"donations",
		"expenses",
		"admin_sessions",
		"pets",
	}
	for _, table := range tables {
		if _, err := tx.ExecContext(ctx, "DELETE FROM "+table); err != nil {
			return fmt.Errorf("clear table %s: %w", table, err)
		}
	}

	var hasSequence int
	if err := tx.QueryRowContext(
		ctx,
		"SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'",
	).Scan(&hasSequence); err != nil {
		return fmt.Errorf("check sqlite_sequence: %w", err)
	}
	if hasSequence > 0 {
		if _, err := tx.ExecContext(
			ctx,
			"DELETE FROM sqlite_sequence WHERE name IN ('pets', 'donations', 'expenses', 'adoption_requests')",
		); err != nil {
			return fmt.Errorf("reset sqlite_sequence: %w", err)
		}
	}

	return nil
}

func countSeedResult(ctx context.Context, sqlDB *sql.DB, seeded bool) (SeedResult, error) {
	res := SeedResult{Seeded: seeded}
	queries := []struct {
		query string
		dest  *int
	}{
		{"SELECT COUNT(*) FROM pets", &res.Pets},
		{"SELECT COUNT(*) FROM donations", &res.Donations},
		{"SELECT COUNT(*) FROM expenses", &res.Expenses},
		{"SELECT COUNT(*) FROM adoption_requests", &res.AdoptionRequests},
	}
	for _, q := range queries {
		if err := sqlDB.QueryRowContext(ctx, q.query).Scan(q.dest); err != nil {
			return SeedResult{}, fmt.Errorf("count rows (%s): %w", q.query, err)
		}
	}
	return res, nil
}

func copySeedAssets(seedAssetsDir, uploadDir string, pets []seedPet) {
	if seedAssetsDir == "" {
		return
	}
	for _, p := range pets {
		src := filepath.Join(seedAssetsDir, p.assetFile)
		dst := filepath.Join(uploadDir, p.assetFile)

		if _, err := os.Stat(dst); err == nil {
			continue
		}
		if err := copyFile(src, dst); err != nil {
			slog.Warn("seed asset copy skipped", "file", p.assetFile, "error", err)
		}
	}
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()

	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		_ = os.Remove(dst)
		return err
	}
	return out.Close()
}

func defaultSeedPets() []seedPet {
	return []seedPet{
		{
			name:            "Барсик",
			species:         "cat",
			age:             "2 года",
			shelterName:     "Добрый Дом",
			description:     "Ласковый рыжий кот после ДТП. Нужна срочная операция на зубах, обезболивающие и лечебный корм на время восстановления.",
			assetFile:       "seed-barsik.jpg",
			goalAmount:      350,
			collectedAmount: 210,
			status:          "open",
			isUrgent:        1,
			createdAt:       "2026-12-18T09:00:00Z",
		},
		{
			name:            "Рекс",
			species:         "dog",
			age:             "4 года",
			shelterName:     "Шанс на жизнь",
			description:     "Дружелюбный пёс, найденный на трассе с травмой лапы. Собираем на рентген, курс антибиотиков и реабилитацию в клинике.",
			assetFile:       "seed-reks.jpg",
			goalAmount:      600,
			collectedAmount: 420,
			status:          "open",
			isUrgent:        1,
			createdAt:       "2026-12-17T14:30:00Z",
		},
		{
			name:            "Лайма",
			species:         "dog",
			age:             "1 год",
			shelterName:     "Хвостики Минска",
			description:     "Молодая энергичная собака готовится к вакцинации и стерилизации. Также нужен тёплый комбинезон и корм для чувствительного ЖКТ.",
			assetFile:       "seed-laima.jpg",
			goalAmount:      450,
			collectedAmount: 145,
			status:          "open",
			isUrgent:        1,
			createdAt:       "2026-12-16T11:20:00Z",
		},
		{
			name:            "Муся",
			species:         "cat",
			age:             "3 года",
			shelterName:     "Лапа помощи",
			description:     "Спокойная трёхцветная кошка ищет любящую семью. Собираем на плановые прививки, обработку от паразитов и запас качественного корма.",
			assetFile:       "seed-musya.jpg",
			goalAmount:      220,
			collectedAmount: 95,
			status:          "open",
			isUrgent:        0,
			createdAt:       "2026-12-15T16:45:00Z",
		},
		{
			name:            "Барон",
			species:         "dog",
			age:             "6 лет",
			shelterName:     "Добрый Дом",
			description:     "Умный и преданный метис овчарки. Нужна поддержка на содержание в тёплом вольере, витамины для суставов и ежемесячный осмотр ветеринара.",
			assetFile:       "seed-baron.jpg",
			goalAmount:      500,
			collectedAmount: 180,
			status:          "open",
			isUrgent:        0,
			createdAt:       "2026-12-14T10:15:00Z",
		},
		{
			name:            "Плюша",
			species:         "other",
			age:             "10 месяцев",
			shelterName:     "Хвостики Минска",
			description:     "Декоративный кролик, которого передали в приют из-за переезда хозяев. Нужны просторный вольер, сено, поилка и осмотр ратолога.",
			assetFile:       "seed-plyusha.jpg",
			goalAmount:      180,
			collectedAmount: 70,
			status:          "open",
			isUrgent:        0,
			createdAt:       "2026-12-13T08:50:00Z",
		},
		{
			name:            "Снежок",
			species:         "cat",
			age:             "1.5 года",
			shelterName:     "Лапа помощи",
			description:     "Белоснежный кот полностью прошёл курс лечения и стерилизацию благодаря вашей помощи. Сбор закрыт, Снежок готов к переезду домой.",
			assetFile:       "seed-snezhok.jpg",
			goalAmount:      240,
			collectedAmount: 240,
			status:          "closed",
			isUrgent:        0,
			createdAt:       "2026-12-10T12:00:00Z",
		},
		{
			name:            "Нора",
			species:         "dog",
			age:             "5 лет",
			shelterName:     "Шанс на жизнь",
			description:     "Операция и реабилитация Норы успешно оплачены полностью. Остаток средств направлен на лечебный корм для других подопечных приюта.",
			assetFile:       "seed-nora.jpg",
			goalAmount:      380,
			collectedAmount: 400,
			status:          "closed",
			isUrgent:        0,
			createdAt:       "2026-12-08T15:10:00Z",
		},
	}
}

func defaultSeedDonations() []seedDonation {
	return []seedDonation{
		{petIndex: 0, donorName: "Алексей", isAnonymous: 0, amount: 50, purpose: "Лечение", message: "Выздоравливай скорее, Барсик!", createdAt: "2026-12-19T18:10:00Z"},
		{petIndex: 0, donorName: "Мария К.", isAnonymous: 0, amount: 80, purpose: "Операция", message: "Держись, малыш!", createdAt: "2026-12-19T12:05:00Z"},
		{petIndex: 0, donorName: "Аноним", isAnonymous: 1, amount: 80, purpose: "Лечебный корм", message: "", createdAt: "2026-12-18T20:40:00Z"},

		{petIndex: 1, donorName: "Дмитрий", isAnonymous: 0, amount: 120, purpose: "Рентген и анализы", message: "Пусть лапа скорее заживёт.", createdAt: "2026-12-19T16:30:00Z"},
		{petIndex: 1, donorName: "Ольга С.", isAnonymous: 0, amount: 150, purpose: "Лекарства", message: "Спасибо волонтёрам за заботу!", createdAt: "2026-12-18T17:15:00Z"},
		{petIndex: 1, donorName: "Аноним", isAnonymous: 1, amount: 150, purpose: "Реабилитация", message: "", createdAt: "2026-12-18T09:50:00Z"},

		{petIndex: 2, donorName: "Анна", isAnonymous: 0, amount: 45, purpose: "Прививка", message: "Лайма обязательно найдёт дом!", createdAt: "2026-12-19T10:20:00Z"},
		{petIndex: 2, donorName: "Сергей", isAnonymous: 0, amount: 100, purpose: "Стерилизация", message: "", createdAt: "2026-12-17T19:00:00Z"},

		{petIndex: 3, donorName: "Екатерина", isAnonymous: 0, amount: 30, purpose: "Корм", message: "На вкусняшки для Муси.", createdAt: "2026-12-18T11:30:00Z"},
		{petIndex: 3, donorName: "Игорь", isAnonymous: 0, amount: 65, purpose: "Вакцинация", message: "", createdAt: "2026-12-16T14:40:00Z"},

		{petIndex: 4, donorName: "Наталья", isAnonymous: 0, amount: 80, purpose: "Витамины", message: "Здоровья Барону!", createdAt: "2026-12-17T13:10:00Z"},
		{petIndex: 4, donorName: "Аноним", isAnonymous: 1, amount: 100, purpose: "Тёплый вольер", message: "", createdAt: "2026-12-15T18:25:00Z"},

		{petIndex: 5, donorName: "Полина", isAnonymous: 0, amount: 20, purpose: "Сено и корм", message: "Какая милая Плюша!", createdAt: "2026-12-16T09:05:00Z"},
		{petIndex: 5, donorName: "Артём", isAnonymous: 0, amount: 50, purpose: "Осмотр ратолога", message: "", createdAt: "2026-12-14T15:55:00Z"},

		{petIndex: 6, donorName: "Виктория", isAnonymous: 0, amount: 100, purpose: "Стерилизация", message: "Рада помочь Снежку!", createdAt: "2026-12-12T17:00:00Z"},
		{petIndex: 6, donorName: "Андрей", isAnonymous: 0, amount: 140, purpose: "Лечение и уход", message: "Удачи в новой семье!", createdAt: "2026-12-11T10:30:00Z"},

		{petIndex: 7, donorName: "Елена В.", isAnonymous: 0, amount: 150, purpose: "Операция", message: "Пусть всё пройдёт отлично.", createdAt: "2026-12-10T18:45:00Z"},
		{petIndex: 7, donorName: "Максим", isAnonymous: 0, amount: 250, purpose: "Реабилитация", message: "Закрываем сбор для Норы!", createdAt: "2026-12-09T14:20:00Z"},
	}
}

func defaultSeedExpenses() []seedExpense {
	return []seedExpense{
		{
			petIndex:   1,
			category:   "medical",
			title:      "Рентген, общий анализ крови и первичный осмотр Рекса",
			amount:     260,
			receiptURL: "",
			spentAt:    "2026-12-18",
			createdAt:  "2026-12-18T19:00:00Z",
		},
		{
			petIndex:   0,
			category:   "medical",
			title:      "Приём стоматолога и курс обезболивающих для Барсика",
			amount:     140,
			receiptURL: "",
			spentAt:    "2026-12-19",
			createdAt:  "2026-12-19T15:30:00Z",
		},
		{
			petIndex:   3,
			category:   "food",
			title:      "Закупка лечебного сухого и влажного корма для Муси",
			amount:     95,
			receiptURL: "",
			spentAt:    "2026-12-17",
			createdAt:  "2026-12-17T12:15:00Z",
		},
		{
			petIndex:   6,
			category:   "sterilization",
			title:      "Плановая стерилизация и постоперационное наблюдение Снежка",
			amount:     180,
			receiptURL: "",
			spentAt:    "2026-12-13",
			createdAt:  "2026-12-13T17:40:00Z",
		},
		{
			petIndex:   -1,
			category:   "shelter",
			title:      "Оплата аренды, утепления и дезинфекции общих вольеров",
			amount:     220,
			receiptURL: "",
			spentAt:    "2026-12-16",
			createdAt:  "2026-12-16T10:00:00Z",
		},
		{
			petIndex:   5,
			category:   "other",
			title:      "Переноска, поилка и наполнитель для кролика Плюши",
			amount:     55,
			receiptURL: "",
			spentAt:    "2026-12-15",
			createdAt:  "2026-12-15T13:20:00Z",
		},
	}
}

func defaultSeedAdoptionRequests() []seedAdoptionRequest {
	return []seedAdoptionRequest{
		{
			petIndex:      0,
			applicantName: "Мария Ковалёва",
			contact:       "@maria_minsk",
			message:       "Есть опыт ухода за котами, готова приехать на знакомство в выходные.",
			status:        "new",
			adminNote:     "",
			createdAt:     "2026-12-19T14:10:00Z",
			updatedAt:     "2026-12-19T14:10:00Z",
		},
		{
			petIndex:      2,
			applicantName: "Павел Соколов",
			contact:       "+375291112233",
			message:       "Живём в частном доме, ищем активную собаку в семью.",
			status:        "in_review",
			adminNote:     "Договорились о созвоне с волонтёром.",
			createdAt:     "2026-12-18T11:30:00Z",
			updatedAt:     "2026-12-19T09:45:00Z",
		},
		{
			petIndex:      3,
			applicantName: "Ольга Мороз",
			contact:       "olga.moroz@example.com",
			message:       "Давно мечтала о спокойной кошке для квартиры.",
			status:        "new",
			adminNote:     "",
			createdAt:     "2026-12-17T16:20:00Z",
			updatedAt:     "2026-12-17T16:20:00Z",
		},
		{
			petIndex:      6,
			applicantName: "Дмитрий Орлов",
			contact:       "@dmitry_orlov",
			message:       "Готовы забрать Снежка сразу после завершения карантина.",
			status:        "approved",
			adminNote:     "Знакомство прошло отлично, передача запланирована.",
			createdAt:     "2026-12-13T10:00:00Z",
			updatedAt:     "2026-12-15T18:00:00Z",
		},
	}
}
