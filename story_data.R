# story_data.R
# Prepares the data for the scrolling story page (index.qmd).
# Reads the UVA model output and county boundaries, adds the county of each site,
# and returns one list that the page turns into JSON for the D3 charts.

library(dplyr)
library(sf)
library(jsonlite)

# ---- County boundaries (U.S. Census Bureau) ----
counties <- st_read("../va_counties.gpkg", quiet = TRUE) |> st_transform(4326)

# ---- Data centers (Ghate et al. 2026, UVA Dataverse) ----
raw <- read.csv("../ModelOutput.csv", check.names = FALSE)

sites <- st_as_sf(raw, coords = c("lon", "lat"), crs = 4326, remove = FALSE) |>
  st_join(select(counties, GEOID, county = NAMELSAD)) |>
  st_drop_geometry() |>
  mutate(area = case_when(county == "Loudoun County"        ~ "L",
                          county == "Prince William County" ~ "P",
                          GEOID %in% c("51059", "51683")    ~ "F",
                          TRUE                              ~ "O")) |>
  arrange(construction_year, desc(`Predicted_Built-out_Power_mean`)) |>
  mutate(id = row_number())

hourly <- function(prefix) {
  m <- as.matrix(sites[, sprintf("%s%02d", prefix, 0:23)])
  round(m, 2)
}
typical <- hourly("Typical_Day_Facility_Power_mean_AtHour_")
hottest <- hourly("Peak_Temperature_Day_Facility_Power_mean_AtHour_")
it_load <- hourly("IT_power_mean_AtHour_")

# footprint polygon is stored as text: [[lat, lon], ...]; flip to [lon, lat]
footprint <- lapply(sites$building_footprint_polygon, function(txt) {
  xy <- fromJSON(txt)
  round(xy[, 2:1], 5)
})

site_list <- lapply(seq_len(nrow(sites)), function(i) {
  s <- sites[i, ]
  list(id = s$id, lat = round(s$lat, 5), lon = round(s$lon, 5),
       y = s$construction_year, a = s$area, c = s$county,
       p = round(s$`Predicted_Built-out_Power_mean`, 1),
       s = round(s$`Predicted_Built-out_Power_std`, 1),
       t = s$Predicted_Facility_Type,
       fl = s$number_of_floors, ba = round(s$total_building_area),
       ds = round(s$distance_to_substation), dt = round(s$distance_to_transmission),
       dr = round(s$distance_to_residential), dh = round(s$distance_to_highway),
       h = typical[i, ], k = hottest[i, ], it = it_load[i, ],
       fp = footprint[[i]])
})

# ---- County shapes: all of Virginia (simplified) ----
geo <- counties |>
  st_transform(3857) |> st_simplify(dTolerance = 250, preserveTopology = TRUE) |> st_transform(4326) |>
  mutate(nova = GEOID %in% c("51059", "51107", "51153", "51683")) |>
  select(GEOID, name = NAMELSAD, nova)
tmp <- tempfile(fileext = ".geojson")
st_write(geo, tmp, quiet = TRUE, layer_options = "COORDINATE_PRECISION=4")
county_geo <- fromJSON(tmp, simplifyVector = FALSE)

story_data <- list(sites = site_list, counties = county_geo)

# ---- Numbers used in the text ----
nova  <- filter(sites, area != "O")
power <- sites$`Predicted_Built-out_Power_mean`
pw    <- nova$`Predicted_Built-out_Power_mean`
per   <- cut(nova$construction_year, c(2010, 2015, 2019, 2024), labels = FALSE)
cum_share <- function(yr) sum(pw[nova$area == "P" & nova$construction_year <= yr]) / sum(pw[nova$construction_year <= yr])
new_share <- function(k) sum(pw[nova$area == "P" & per == k]) / sum(pw[per == k])
by_year   <- tapply(power, sites$construction_year, sum)
load_typ  <- colSums(typical)
load_hot  <- colSums(hottest)
eia_2024_twh <- 138.044772   # EIA State Electricity Profile 2024, Virginia total retail sales
eia_2024_cap <- 29147        # EIA State Electricity Profile 2024, Virginia net summer capacity (MW)
recent    <- per == 3
far       <- nova$distance_to_substation > 1000

nums <- list(
  n_sites    = nrow(sites),
  total_mw   = sum(power),
  share_2017 = sum(power[sites$construction_year >= 2017]) / sum(power),
  n_before   = sum(sites$construction_year < 2017),
  n_after    = sum(sites$construction_year >= 2017),
  mw_2017    = by_year[["2017"]],
  mw_before  = sum(power[sites$construction_year < 2017]),
  nova_share = sum(pw) / sum(power),
  loudoun_mw = sum(power[sites$area == "L"]),
  pw_mw      = sum(power[sites$area == "P"]),
  floor_sqft = sum(sites$total_building_area),
  pentagons  = sum(sites$total_building_area) / 6.6e6,   # Pentagon: about 6.6 million sq ft of floor space
  pw_2015 = cum_share(2015), pw_2016 = cum_share(2016), pw_2019 = cum_share(2019), pw_2024 = cum_share(2024),
  new_1 = new_share(1), new_2 = new_share(2), new_3 = new_share(3),
  loudoun_end = sum(pw[nova$area == "L"]) / sum(pw),
  med_size  = tapply(pw, per, median),
  size_p    = kruskal.test(pw ~ per)$p.value,
  load_min  = min(load_typ), load_max = max(load_typ), load_mean = mean(load_typ),
  load_swing = (max(load_typ) - min(load_typ)) / min(load_typ),
  hot_up    = max(load_hot) / max(load_typ) - 1,
  it_mean   = mean(colSums(it_load)),
  twh       = mean(load_typ) * 8760 / 1e6,
  eia_twh   = eia_2024_twh,
  cap_mw    = eia_2024_cap,
  load_2016 = sum(rowMeans(typical)[sites$construction_year <= 2016]),
  far_mw    = sum(pw[recent & far]), far_share = sum(pw[recent & far]) / sum(pw[recent]),
  far_l     = sum(pw[recent & far & nova$area == "L"]) / sum(pw[recent & nova$area == "L"]),
  far_p     = sum(pw[recent & far & nova$area == "P"]) / sum(pw[recent & nova$area == "P"]),
  near_home = mean(nova$distance_to_residential <= 100),
  sd_ratio  = median(sites$`Predicted_Built-out_Power_std` / power)
)
big15 <- nova |> filter(per == 3) |> slice_max(`Predicted_Built-out_Power_mean`, n = 15)
nums$l_2016 <- sum(pw[nova$area == "L" & nova$construction_year <= 2016]) / sum(pw[nova$construction_year <= 2016])
nums$n_nova_2016 <- sum(nova$construction_year <= 2016)
# the close-up view on the map: buildings around the largest 2020-24 site in Prince William
anchor <- nova |> filter(area == "P", construction_year >= 2020) |> slice_max(`Predicted_Built-out_Power_mean`, n = 1)
close  <- sites |> filter(abs(lat - anchor$lat) < 0.05, abs(lon - anchor$lon) < 0.065)
nums$close_n <- nrow(close)
nums$close_3 <- sum(close$construction_year >= 2020)
nums$close_2 <- sum(close$construction_year >= 2016 & close$construction_year <= 2019)
type_share <- sites |> group_by(t = Predicted_Facility_Type) |>
  summarise(n = n(), mw = sum(`Predicted_Built-out_Power_mean`)) |>
  mutate(n = n / sum(n), mw = mw / sum(mw))
nums$lc_n  <- type_share$n[type_share$t == "Large Campus"]
nums$lc_mw <- type_share$mw[type_share$t == "Large Campus"]
nums$small_n  <- sum(type_share$n[type_share$t %in% c("Enterprise", "Colocation")])
nums$small_mw <- sum(type_share$mw[type_share$t %in% c("Enterprise", "Colocation")])
nums$big_p <- sum(big15$area == "P"); nums$big_l <- sum(big15$area == "L")

pct <- function(x) paste0(round(100 * x), "%")
fmt <- function(x) format(round(x), big.mark = ",")
