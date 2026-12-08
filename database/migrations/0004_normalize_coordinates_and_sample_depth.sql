-- SoloSmart | Normalize coordinates and soil sample depth
-- Coordinates remain numeric in separate latitude/longitude columns.
-- The application displays them as "latitude, longitude" with four decimals.
-- Existing soil samples are standardized to the 0-20 cm layer.

UPDATE sampling_points
SET latitude = ROUND(latitude, 4),
    longitude = ROUND(longitude, 4);

UPDATE properties
SET centroid_lat = CASE WHEN centroid_lat IS NULL THEN NULL ELSE ROUND(centroid_lat, 4) END,
    centroid_lon = CASE WHEN centroid_lon IS NULL THEN NULL ELSE ROUND(centroid_lon, 4) END;

UPDATE soil_samples
SET depth_from_cm = 0,
    depth_to_cm = 20;
